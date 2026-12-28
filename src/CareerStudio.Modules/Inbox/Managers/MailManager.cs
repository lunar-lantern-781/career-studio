using System.Security.Cryptography;
using CareerStudio.Modules.Ai.ExternalServices;
using CareerStudio.Modules.Identity.ExternalServices;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Inbox.DataObjects;
using CareerStudio.Modules.Inbox.ExternalServices;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Jobs.Managers;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Inbox.Managers;

/// <summary>
/// Job requirements from email, for the signed-in account (ADR 0039): its forwarding address, its Gmail
/// connection, its morning email, and the requirements that were found. Accounts only.
/// </summary>
public sealed class MailManager(
    CareerStudioDbContext db, ICurrentUser currentUser, MailIntake intake, IGmailClient gmail, IEmailSender sender, IAgentModel model, PositionManager positions,
    IDataProtectionProvider protection, BusinessObjects.TokenVault vault, IOptions<MailOptions> options, TimeProvider clock, ILogger<MailManager> logger)
{
    public const string StatePurpose = "CareerStudio.Inbox.GmailState.v1";
    public const int StateMinutes = 15;
    public const int MaxLeads = 100;
    /// <summary>How many replies one check may ask to be prepared: each takes several AI runs.</summary>
    public const int MaxPreparedPerCheck = 5;
    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    // A morning email needs a way to send email, an address to link to, and something that starts the run each day.
    private bool CanEmail => sender.IsConfigured && intake.PublicUrl is not null && options.Value.MorningRun;

    private void RequireAccount()
    {
        if (currentUser.IsGuest) throw new AccountException(403, "account_required", "Create an account to have job emails read for you: it is free.");
    }

    /// <summary>For what reads mail or writes to the account's address: the address must be one the person has confirmed.</summary>
    private async Task RequireConfirmedAsync(CancellationToken ct)
    {
        RequireAccount();
        if (!await intake.ConfirmedAsync(currentUser.UserId, ct))
            throw new AccountException(403, "email_unconfirmed", "Confirm your email address first: open the link we emailed you.");
    }

    public async Task<MailStatusDto> GetAsync(CancellationToken ct)
    {
        RequireAccount();
        var s = await intake.SettingsAsync(currentUser.UserId, ct);
        var fresh = await db.Set<JobLead>().CountAsync(l => l.UserId == s.UserId && l.Status == LeadStatus.New, ct);
        return new MailStatusDto(intake.ForwardAddressOf(s),
            s.ForwardConfirmAt is { } at ? new ForwardConfirmDto(s.ForwardConfirmCode, s.ForwardConfirmLink, Utc(at)) : null,
            new GmailStatusDto(gmail.IsConfigured && intake.PublicUrl is not null, s.GmailToken is not null, s.GmailAddress, s.GmailCheckedAt is { } c ? Utc(c) : null, s.GmailProblem, s.GmailToken is not null && s.GmailCanDraft, s.GmailIncludePromotions),
            new DigestDto(s.DigestOn, s.DigestHour, s.TimeZone), CanEmail, fresh, model.IsConfigured) { Auto = new AutoPrepareDto(s.AutoPrepare, s.AutoPrepareMin) };
    }

    public async Task<MailStatusDto> SetDigestAsync(SetDigestRequest? request, CancellationToken ct)
    {
        if (request?.On == true) await RequireConfirmedAsync(ct);
        else RequireAccount();
        var errors = new Dictionary<string, string[]>();
        if (request?.On is null) errors["on"] = ["Say whether the morning email is on or off."];
        if (request?.Hour is not (>= 0 and <= 23)) errors["hour"] = ["Choose an hour of the day."];
        var zone = request?.TimeZone?.Trim() ?? "";
        if (zone.Length is 0 or > 64 || !TimeZoneInfo.TryFindSystemTimeZoneById(zone, out _)) errors["timeZone"] = ["Choose a time zone from the list."];
        if (errors.Count > 0) throw new ValidationFailedException(errors);
        if (request!.On == true && !CanEmail)
            throw new AccountException(409, "email_unavailable", "The morning email is not switched on for this copy of Career Studio yet.");

        var s = await intake.SettingsAsync(currentUser.UserId, ct);
        (s.DigestOn, s.DigestHour, s.TimeZone) = (request.On!.Value, request.Hour!.Value, zone);
        await db.SaveChangesAsync(ct);
        return await GetAsync(ct);
    }

    /// <summary>Whether a reply is prepared, without being asked, for a requirement that names enough of the person's top strengths.</summary>
    public async Task<MailStatusDto> SetAutoPrepareAsync(SetAutoPrepareRequest? request, CancellationToken ct)
    {
        RequireAccount();
        var errors = new Dictionary<string, string[]>();
        if (request?.On is null) errors["on"] = ["Say whether replies are prepared automatically."];
        if (request?.MinTopStrengths is not (>= 1 and <= 5)) errors["minTopStrengths"] = ["Choose from 1 to 5 top strengths."];
        if (errors.Count > 0) throw new ValidationFailedException(errors);
        var s = await intake.SettingsAsync(currentUser.UserId, ct);
        (s.AutoPrepare, s.AutoPrepareMin) = (request!.On!.Value, request.MinTopStrengths!.Value);
        await db.SaveChangesAsync(ct);
        return await GetAsync(ct);
    }

    /// <summary>Whether a Gmail check also reads the Promotions tab (ADR 0053).</summary>
    public async Task<MailStatusDto> SetPromotionsAsync(SetPromotionsRequest? request, CancellationToken ct)
    {
        RequireAccount();
        if (request?.On is null) throw new ValidationFailedException(new Dictionary<string, string[]> { ["on"] = ["Say whether Promotions is checked too."] });
        var s = await intake.SettingsAsync(currentUser.UserId, ct);
        s.GmailIncludePromotions = request.On.Value;
        await db.SaveChangesAsync(ct);
        return await GetAsync(ct);
    }

    // ---- Gmail ----

    private string RedirectUri => $"{intake.PublicUrl}/api/v1/mail/gmail/callback";

    /// <summary>The address on Google's site to send the person to. It carries a note of who asked, which only this application can read.</summary>
    public string GmailConnectUrl()
    {
        RequireAccount();
        if (!gmail.IsConfigured || intake.PublicUrl is null || !vault.CanSeal) throw new AccountException(409, "gmail_unavailable", "Connecting Gmail is not set up on this copy of Career Studio. Forwarding still works.");
        var state = protection.CreateProtector(StatePurpose).Protect($"{currentUser.UserId:N}|{new DateTimeOffset(Now.AddMinutes(StateMinutes)).ToUnixTimeSeconds()}");
        return gmail.AuthUrl(state, RedirectUri);
    }

    /// <summary>
    /// Google sends the person back here. The note must be one this application wrote, for this same person, a
    /// short while ago. Returns how it went, as a word the page shows a message for.
    /// </summary>
    public async Task<string> GmailCallbackAsync(string? code, string? state, string? error, CancellationToken ct)
    {
        await RequireConfirmedAsync(ct);
        if (!string.IsNullOrEmpty(error) || string.IsNullOrEmpty(code) || string.IsNullOrEmpty(state)) return "declined";
        try
        {
            var parts = protection.CreateProtector(StatePurpose).Unprotect(state).Split('|');
            if (parts.Length != 2 || parts[0] != currentUser.UserId.ToString("N") || !long.TryParse(parts[1], out var until) || DateTimeOffset.FromUnixTimeSeconds(until).UtcDateTime < Now) return "expired";
        }
        catch (CryptographicException)
        {
            return "expired";
        }
        if (!gmail.IsConfigured || intake.PublicUrl is null) return "failed";

        GmailGrant grant;
        try
        {
            grant = await gmail.ExchangeAsync(code, RedirectUri, ct);
        }
        catch (GmailException e)
        {
            logger.LogWarning("A Gmail connection could not be completed: {Reason}", e.Message);
            return "failed";
        }
        var s = await intake.SettingsAsync(currentUser.UserId, ct);
        (s.GmailToken, s.GmailAddress, s.GmailConnectedAt, s.GmailProblem, s.GmailCanDraft) =
            (vault.Seal(grant.RefreshToken), grant.Address.Length > 0 ? grant.Address : null, Now, null, grant.CanDraft);
        await db.SaveChangesAsync(ct);
        return "connected";
    }

    /// <summary>Forgets the Gmail connection and tells Google the permission is given up. What was already found stays.</summary>
    public async Task<MailStatusDto> GmailDisconnectAsync(CancellationToken ct)
    {
        RequireAccount();
        var s = await intake.SettingsAsync(currentUser.UserId, ct);
        if (s.GmailToken is { } kept)
        {
            try { await gmail.RevokeAsync(vault.Open(kept), ct); }
            catch (CryptographicException) { }
        }
        (s.GmailToken, s.GmailAddress, s.GmailConnectedAt, s.GmailCheckedAt, s.GmailProblem, s.GmailCanDraft) = (null, null, null, null, null, false);
        await db.SaveChangesAsync(ct);
        return await GetAsync(ct);
    }

    /// <summary>A look at Gmail now, asked for by the person. A few a day, because each one reads mail with the AI.</summary>
    public async Task<MailCheckDto> CheckNowAsync(CancellationToken ct)
    {
        await RequireConfirmedAsync(ct);
        var s = await intake.SettingsAsync(currentUser.UserId, ct);
        if (s.GmailToken is null) throw new AccountException(409, "gmail_not_connected", "Gmail is not connected. Choose Connect Gmail on this page, then check again.");
        var day = DateOnly.FromDateTime(Now);
        if (s.CountDay != day) (s.CountDay, s.ReadsToday, s.ReceivedToday, s.ChecksToday) = (day, 0, 0, 0);
        if (s.ChecksToday >= options.Value.ManualChecksPerDay)
            throw new AccountException(429, "check_limit_reached", "That is all the checks for today. Your email is checked again in the morning.");
        s.ChecksToday++;
        var kept = new List<JobLead>();
        var result = await intake.CheckGmailAsync(s, ct, kept);
        await db.SaveChangesAsync(ct);
        if (s.GmailProblem is { } problem) throw new AccountException(502, "gmail_failed", problem);
        if (!s.AutoPrepare || kept.Count == 0) return result;
        // Which of the new ones name enough of the person's top strengths: the page asks for a reply to each, one at a time.
        var named = await intake.NamedAsync(s.UserId, kept, ct);
        return result with { ToPrepare = kept.Where(l => named[l.Id].TopStrengths >= s.AutoPrepareMin).Select(l => l.Id).Take(MaxPreparedPerCheck).ToList() };
    }

    // ---- What was found ----

    private IQueryable<JobLead> Mine => db.Set<JobLead>().Where(l => l.UserId == currentUser.UserId);

    public async Task<IReadOnlyList<JobLeadDto>> LeadsAsync(CancellationToken ct)
    {
        RequireAccount();
        // New ones first, then the rest, newest first. The email's text is left out of the list.
        var leads = await Mine.AsNoTracking().OrderBy(l => l.Status == LeadStatus.New ? 0 : 1).ThenByDescending(l => l.ReceivedAt).Take(MaxLeads)
            .Select(l => new JobLead { Id = l.Id, UserId = l.UserId, Source = l.Source, FromName = l.FromName, FromAddress = l.FromAddress, Subject = l.Subject, ReceivedAt = l.ReceivedAt,
                Title = l.Title, Company = l.Company, Location = l.Location, Terms = l.Terms, Status = l.Status, PositionId = l.PositionId, Method = l.Method, Description = l.Description,
                PreparedAt = l.PreparedAt, DraftId = l.DraftId, PrepNotesJson = l.PrepNotesJson })
            .ToListAsync(ct);
        var named = await intake.NamedAsync(currentUser.UserId, leads, ct);
        var sent = await SentLeadsAsync(leads.Where(l => l.DraftId is not null).Select(l => l.Id).ToList(), ct);
        return leads.Select(l => ToDto(l, named[l.Id], sent.Contains(l.Id))).ToList();
    }

    public async Task<JobLeadDto> LeadAsync(Guid id, CancellationToken ct)
    {
        RequireAccount();
        var lead = await Mine.AsNoTracking().FirstOrDefaultAsync(l => l.Id == id, ct) ?? throw new NotFoundException("That job email");
        var named = await intake.NamedAsync(currentUser.UserId, [lead], ct);
        return ToDto(lead, named[lead.Id], (await SentLeadsAsync([lead.Id], ct)).Contains(lead.Id)) with { Description = lead.Description };
    }

    /// <summary>
    /// When the reply of this job email was prepared, but only while the job it was made for still exists and has its reply: after the job is
    /// deleted the email counts as not prepared (a new preparation makes a new job and a new reply).
    /// </summary>
    public async Task<DateTime?> PreparedAtAsync(JobLeadDto lead, CancellationToken ct) =>
        lead.PreparedAt is not null && lead.PositionId is { } id && await db.Positions.AsNoTracking().AnyAsync(p => p.Id == id && p.UserId == currentUser.UserId && p.ReplyJson != null, ct)
            ? lead.PreparedAt : null;

    /// <summary>Which of these job emails had a reply sent from the app: their draft is no longer waiting (it may still be in Gmail).</summary>
    private async Task<HashSet<Guid>> SentLeadsAsync(List<Guid> leadIds, CancellationToken ct) => leadIds.Count == 0 ? []
        : (await db.Set<ReplySend>().AsNoTracking().Where(s => s.UserId == currentUser.UserId && s.Status == SendStatus.Sent && leadIds.Contains(s.LeadId)).Select(s => s.LeadId).Distinct().ToListAsync(ct)).ToHashSet();

    /// <summary>Makes the requirement one of the person's jobs: its title, company and text become the job. Asking twice gives the same job.</summary>
    public async Task<JobLeadDto> AddAsync(Guid id, CancellationToken ct)
    {
        RequireAccount();
        var lead = await Mine.FirstOrDefaultAsync(l => l.Id == id, ct) ?? throw new NotFoundException("That job email");
        if (lead.PositionId is { } existing && await db.Positions.AnyAsync(p => p.Id == existing && p.UserId == currentUser.UserId, ct)) return await LeadAsync(id, ct);
        var position = await positions.CreateAsync(new CreatePositionRequest(lead.Title, lead.Company, lead.Description), ct);
        (lead.PositionId, lead.Status) = (position.Id, LeadStatus.Added);
        await db.SaveChangesAsync(ct);
        return await LeadAsync(id, ct);
    }

    public async Task<JobLeadDto> DismissAsync(Guid id, bool dismissed, CancellationToken ct)
    {
        RequireAccount();
        var lead = await Mine.FirstOrDefaultAsync(l => l.Id == id, ct) ?? throw new NotFoundException("That job email");
        if (lead.Status != LeadStatus.Added) lead.Status = dismissed ? LeadStatus.Dismissed : LeadStatus.New;
        await db.SaveChangesAsync(ct);
        return await LeadAsync(id, ct);
    }

    /// <summary>
    /// Forgets everything kept about the account's email: the Gmail connection (given up at Google too), every
    /// requirement found, and the morning email. The forwarding address is replaced, so the old one stops working.
    /// Jobs already added stay: they are the person's own.
    /// </summary>
    public async Task DeleteAllAsync(CancellationToken ct)
    {
        RequireAccount();
        var s = await intake.SettingsAsync(currentUser.UserId, ct);
        if (s.GmailToken is { } kept)
        {
            try { await gmail.RevokeAsync(vault.Open(kept), ct); }
            catch (CryptographicException) { }
        }
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        await Mine.ExecuteDeleteAsync(ct);
        await ForgetSendsAsync(ct);
        db.Set<MailSettings>().Remove(s);
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
    }

    /// <summary>
    /// The send records go with the rest of the person's email data: the audit rows and the send records are deleted. The one exception is
    /// what the 5-an-hour and 20-a-day limits and an unconfirmed send still need for the next 24 hours: the records of that window stay, with the
    /// address, subject, attachment, Gmail id, job email, job and key blanked (only the person, the time and the outcome remain), and are
    /// removed by the daily cleanup 24 hours after the send. Otherwise deleting would reset the limits or clear an unconfirmed hold.
    /// </summary>
    private async Task ForgetSendsAsync(CancellationToken ct)
    {
        var me = currentUser.UserId;
        // The same lock a send takes when it saves its outcome: a send finishing now sees the rows as they are after this, and writes no address back.
        await SendLock.AcquireAsync(db, me, ct);
        await db.Set<ReplySendAudit>().Where(a => a.UserId == me).ExecuteDeleteAsync(ct);
        var windowStart = clock.GetUtcNow().UtcDateTime.AddHours(-ReplySendAudit.AnonymisedKeepHours);
        await db.Set<ReplySend>().Where(r => r.UserId == me && r.CreatedAt <= windowStart).ExecuteDeleteAsync(ct);
        var keep = await db.Set<ReplySend>().Where(r => r.UserId == me).ToListAsync(ct);
        foreach (var r in keep)
        {
            r.Anonymised = true;
            // A send that never reported back is, from now on, unknown: nothing can finish it.
            if (r.Status == SendStatus.Sending) r.Status = SendStatus.Unknown;
            (r.LeadId, r.PositionId, r.AttachmentId, r.GmailMessageId) = (Guid.Empty, Guid.Empty, null, null);
            (r.ToAddress, r.Subject, r.AttachmentName, r.ContentHash) = ("", "", "", "");
            r.ClientKey = Guid.NewGuid().ToString("N");
        }
    }

    private static JobLeadDto ToDto(JobLead l, (IReadOnlyList<string> Skills, int TopStrengths) named, bool replySent = false) =>
        new(l.Id, l.Source, l.FromName, l.FromAddress, l.Subject, Utc(l.ReceivedAt), l.Title, l.Company, l.Location, l.Terms, l.Status, l.PositionId, l.Method, named.Skills)
        {
            TopStrengthsNamed = named.TopStrengths, PreparedAt = l.PreparedAt is { } at ? Utc(at) : null, HasDraft = l.DraftId is not null && !replySent, DraftMayRemain = l.DraftId is not null && replySent, PrepNotes = MailPrepManager.Notes(l.PrepNotesJson),
        };

    private static DateTime Utc(DateTime value) => DateTime.SpecifyKind(value, DateTimeKind.Utc);
}
