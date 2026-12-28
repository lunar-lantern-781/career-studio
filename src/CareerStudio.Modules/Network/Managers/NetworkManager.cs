using System.Security.Cryptography;
using System.Text.Json;
using CareerStudio.Modules.Ai.ExternalServices;
using CareerStudio.Modules.Exports.Managers;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Inbox.BusinessObjects;
using CareerStudio.Modules.Inbox.DataObjects;
using CareerStudio.Modules.Inbox.ExternalServices;
using CareerStudio.Modules.Inbox.Managers;
using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Jobs.Managers;
using CareerStudio.Modules.Network.BusinessObjects;
using CareerStudio.Modules.Network.DataObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Network.Managers;

public sealed class NetworkOptions
{
    public const string Section = "Network";
    /// <summary>Messages written by the AI agent one person may have in a calendar month; past it they are written plainly.</summary>
    public int MonthlyAiMessages { get; set; } = 30;
    /// <summary>The most published contacts one search shows.</summary>
    public int SearchResults { get; set; } = 50;
}

/// <summary>
/// Recruiters and networking for a job seeker (ADR 0051): finding the people to talk to about a job, keeping them in
/// the person's own list, writing the messages for the person to send, and keeping track of what came of them.
/// Everything here is the current user's own, except the contacts employers published, which are shared and hold
/// nothing about anyone's use of them. Nothing is ever sent: messages are drafts the person sends themselves.
/// </summary>
public sealed class NetworkManager(
    CareerStudioDbContext db, ICurrentUser currentUser, IAgentModel model, Ai.Managers.AiBudget aiBudget, ReplyManager replies,
    MailIntake intake, IGmailClient gmail, TokenVault vault, DownloadManager downloads, IOptions<NetworkOptions> options, TimeProvider clock, ILogger<NetworkManager> logger)
{
    private readonly NetworkOptions _options = options.Value;
    private DateTime Now => clock.GetUtcNow().UtcDateTime;
    private Guid Me => currentUser.UserId;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    /// <summary>A free try has no list of its own to keep: networking is for accounts.</summary>
    private void RequireAccount()
    {
        if (currentUser.IsGuest) throw new AccountException(403, "account_required", "Create an account to keep recruiters and messages: it is free.");
    }

    private static DateTime Utc(DateTime value) => DateTime.SpecifyKind(value, DateTimeKind.Utc);
    private static DateTime? Utc(DateTime? value) => value is { } v ? Utc(v) : null;

    public async Task<NetworkOverviewDto> OverviewAsync(CancellationToken ct)
    {
        RequireAccount();
        var month = new DateTime(Now.Year, Now.Month, 1, 0, 0, 0, DateTimeKind.Utc);
        var ai = await db.Set<OutreachMessage>().CountAsync(m => m.UserId == Me && m.CreatedAt >= month && m.Method == "ai", ct);
        return new NetworkOverviewDto(
            await db.Set<SavedContact>().CountAsync(c => c.UserId == Me, ct),
            await db.Set<ContactReminder>().CountAsync(r => r.UserId == Me && r.DoneAt == null && r.DueAt <= Now.AddDays(1), ct),
            await db.Set<OutreachMessage>().CountAsync(m => m.UserId == Me && m.CreatedAt >= month, ct),
            Math.Max(0, _options.MonthlyAiMessages - ai), model.IsConfigured, _options.MonthlyAiMessages);
    }

    // ---- The person's own contacts ----

    public async Task<IReadOnlyList<SavedContactDto>> ContactsAsync(CancellationToken ct)
    {
        RequireAccount();
        var rows = await db.Set<SavedContact>().AsNoTracking().Where(c => c.UserId == Me).OrderByDescending(c => c.UpdatedAt).Take(NetworkLimits.MaxContacts).ToListAsync(ct);
        return await ToDtosAsync(rows, ct);
    }

    private async Task<IReadOnlyList<SavedContactDto>> ToDtosAsync(IReadOnlyList<SavedContact> rows, CancellationToken ct)
    {
        var ids = rows.Select(r => r.Id).ToList();
        var links = await db.Set<SavedContactJob>().AsNoTracking().Where(l => ids.Contains(l.SavedContactId))
            .Join(db.Positions.Where(p => p.UserId == Me), l => l.PositionId, p => p.Id, (l, p) => new { l.SavedContactId, p.Id, p.Title, p.ClientName, p.Stage }).ToListAsync(ct);
        var reminders = await db.Set<ContactReminder>().AsNoTracking().Where(r => ids.Contains(r.SavedContactId) && r.DoneAt == null).OrderBy(r => r.DueAt).ToListAsync(ct);
        var counts = await db.Set<OutreachMessage>().AsNoTracking().Where(m => ids.Contains(m.SavedContactId)).GroupBy(m => m.SavedContactId)
            .Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(g => g.Key, g => g.Count, ct);
        return rows.Select(c =>
        {
            var next = reminders.FirstOrDefault(r => r.SavedContactId == c.Id);
            return new SavedContactDto(c.Id, c.Name, c.Title, c.Company, c.Kind, c.Email, c.Phone, c.ProfileUrl, c.Location, c.Specialization, c.Source, c.SourceUrl, c.Notes, c.Stage,
                Utc(c.CreatedAt), Utc(c.UpdatedAt), Utc(c.LastContactedAt),
                links.Where(l => l.SavedContactId == c.Id).Select(l => new LinkedJobDto(l.Id, l.Title, l.ClientName, l.Stage)).ToList(),
                next is null ? null : new ReminderDto(next.Id, c.Id, c.Name, Utc(next.DueAt), next.Note, null), counts.GetValueOrDefault(c.Id),
                ContactRules.LinkedInSearch(c.Company, null, null, c.Name));
        }).ToList();
    }

    private async Task<SavedContactDto> OneAsync(Guid id, CancellationToken ct) =>
        (await ToDtosAsync([await db.Set<SavedContact>().AsNoTracking().FirstAsync(c => c.Id == id && c.UserId == Me, ct)], ct))[0];

    private async Task<SavedContact> MineAsync(Guid id, CancellationToken ct) =>
        await db.Set<SavedContact>().FirstOrDefaultAsync(c => c.Id == id && c.UserId == Me, ct) ?? throw new NotFoundException("That contact");

    /// <summary>Someone the person adds: a name, and whatever else they know. An address is kept only as it is written; nothing is filled in for them.</summary>
    public async Task<SavedContactDto> AddAsync(ContactRequest? request, CancellationToken ct)
    {
        RequireAccount();
        if (await db.Set<SavedContact>().CountAsync(c => c.UserId == Me, ct) >= NetworkLimits.MaxContacts)
            throw new StateConflictException("limit_reached", $"You can keep at most {NetworkLimits.MaxContacts} contacts. Delete some you no longer need.");
        var contact = new SavedContact { Id = Guid.CreateVersion7(), UserId = Me, CreatedAt = Now, UpdatedAt = Now, Source = ContactSources.Manual };
        Apply(contact, request ?? new ContactRequest(null, null, null, null, null, null, null, null, null, null, null), adding: true);
        db.Set<SavedContact>().Add(contact);
        await db.SaveChangesAsync(ct);
        return await OneAsync(contact.Id, ct);
    }

    public async Task<SavedContactDto> UpdateAsync(Guid id, ContactRequest? request, CancellationToken ct)
    {
        RequireAccount();
        var contact = await MineAsync(id, ct);
        if (request is not null) Apply(contact, request, adding: false);
        contact.UpdatedAt = Now;
        await db.SaveChangesAsync(ct);
        return await OneAsync(id, ct);
    }

    /// <summary>Checks and applies what the person typed. On an update, only what was given changes; an empty text clears it.</summary>
    private static void Apply(SavedContact c, ContactRequest r, bool adding)
    {
        var errors = new Dictionary<string, string[]>();
        string? Line(string? value, string field, int max, string label)
        {
            if (value is null) return null;
            var text = string.Join(' ', TextSanitizer.SingleLine(value).Split(' ', StringSplitOptions.RemoveEmptyEntries));
            if (text.Length > max) errors[field] = [$"{label} must be {max} characters or fewer."];
            return text;
        }
        var name = Line(r.Name, "name", NetworkLimits.Name, "The name");
        if (adding || name is not null)
        {
            if (string.IsNullOrEmpty(name)) errors["name"] = ["Give the person's name."];
            else c.Name = name;
        }
        if (Line(r.Title, "title", NetworkLimits.Title, "The title") is { } title) c.Title = title.Length == 0 ? null : title;
        if (Line(r.Company, "company", NetworkLimits.Company, "The company") is { } company) c.Company = company.Length == 0 ? null : company;
        if (Line(r.Location, "location", NetworkLimits.Location, "The location") is { } location) c.Location = location.Length == 0 ? null : location;
        if (Line(r.Specialization, "specialization", NetworkLimits.Title, "What they recruit for") is { } spec) c.Specialization = spec.Length == 0 ? null : spec;
        if (Line(r.Phone, "phone", NetworkLimits.Phone, "The phone number") is { } phone) c.Phone = phone.Length == 0 ? null : phone;
        if (r.Email is not null)
        {
            if (r.Email.Trim().Length == 0) c.Email = null;
            else if (ContactRules.CleanEmail(r.Email) is { } email) c.Email = email;
            else errors["email"] = ["Enter an email address like name@example.com."];
        }
        if (r.ProfileUrl is not null)
        {
            if (r.ProfileUrl.Trim().Length == 0) c.ProfileUrl = null;
            else if (ContactRules.CleanUrl(r.ProfileUrl) is { } url) c.ProfileUrl = url;
            else errors["profileUrl"] = ["Enter the profile's full address, starting with https://."];
        }
        if (r.Kind is not null)
        {
            if (ContactKinds.All.Contains(r.Kind)) c.Kind = r.Kind;
            else errors["kind"] = ["Choose what they are from the list."];
        }
        if (r.Stage is not null)
        {
            if (ContactStages.All.Contains(r.Stage)) c.Stage = r.Stage;
            else errors["stage"] = ["Choose where it stands from the list."];
        }
        if (r.Notes is not null)
        {
            var notes = TextSanitizer.MultiLine(r.Notes).Trim();
            if (notes.Length > NetworkLimits.Notes) errors["notes"] = [$"Notes must be {NetworkLimits.Notes:N0} characters or fewer."];
            else c.Notes = notes.Length == 0 ? null : notes;
        }
        if (errors.Count > 0) throw new ValidationFailedException(errors);
    }

    public async Task DeleteAsync(Guid id, CancellationToken ct)
    {
        RequireAccount();
        db.Set<SavedContact>().Remove(await MineAsync(id, ct));
        await db.SaveChangesAsync(ct);
    }

    /// <summary>
    /// Keeps a contact in the person's list: one an employer published, or a recruiter who emailed them about a job.
    /// Saving the same one again returns the one already kept. The job it came with, if any, is linked to it.
    /// </summary>
    public async Task<SavedContactDto> SaveAsync(SaveContactRequest? request, CancellationToken ct)
    {
        RequireAccount();
        SavedContact? contact = null;
        Guid? positionId = request?.PositionId;
        if (request?.ContactId is { } publishedId)
        {
            var published = await db.Set<RecruiterContact>().AsNoTracking().FirstOrDefaultAsync(r => r.Id == publishedId, ct) ?? throw new NotFoundException("That contact");
            contact = await db.Set<SavedContact>().FirstOrDefaultAsync(c => c.UserId == Me && c.ContactId == publishedId, ct);
            contact ??= Add(new SavedContact
            {
                ContactId = published.Id, Name = published.Name ?? (published.Kind == ContactKinds.CompanyRecruiter ? $"{published.Company} recruiting team" : published.Email ?? published.Company),
                Title = published.Title, Company = published.Company, Kind = published.Kind, Email = published.Email, Phone = published.Phone, ProfileUrl = published.ProfileUrl,
                Location = published.Location, Specialization = published.Specialization, Source = ContactSources.Posting, SourceUrl = published.SourceUrl,
            });
        }
        else if (request?.LeadId is { } leadId)
        {
            var lead = await db.Set<JobLead>().AsNoTracking().FirstOrDefaultAsync(l => l.Id == leadId && l.UserId == Me, ct) ?? throw new NotFoundException("That job email");
            var address = ContactRules.CleanEmail(lead.FromAddress);
            contact = address is null ? null : await db.Set<SavedContact>().FirstOrDefaultAsync(c => c.UserId == Me && c.Email == address, ct);
            contact ??= Add(new SavedContact
            {
                Name = ContactRules.PersonName(lead.FromName) ?? (lead.FromName.Trim().Length > 0 ? TextSanitizer.SingleLine(lead.FromName)[..Math.Min(lead.FromName.Trim().Length, NetworkLimits.Name)] : address ?? "Recruiter"),
                Title = "Recruiter", Company = lead.Company, Kind = ContactKinds.JobContact, Email = address, Location = lead.Location, Source = ContactSources.Email,
            });
            positionId ??= lead.PositionId;
        }
        else throw ValidationFailedException.For("contactId", "Say which contact to save.");

        if (positionId is { } pid && await db.Positions.AnyAsync(p => p.Id == pid && p.UserId == Me, ct)
            && !await db.Set<SavedContactJob>().AnyAsync(l => l.SavedContactId == contact.Id && l.PositionId == pid, ct))
            db.Set<SavedContactJob>().Add(new SavedContactJob { SavedContactId = contact.Id, PositionId = pid });
        contact.UpdatedAt = Now;
        await db.SaveChangesAsync(ct);
        return await OneAsync(contact.Id, ct);
    }

    private SavedContact Add(SavedContact contact)
    {
        (contact.Id, contact.UserId, contact.CreatedAt, contact.UpdatedAt) = (Guid.CreateVersion7(), Me, Now, Now);
        db.Set<SavedContact>().Add(contact);
        return contact;
    }

    /// <summary>Ties a contact to one of the person's jobs, or unties it.</summary>
    public async Task<SavedContactDto> LinkAsync(Guid id, LinkJobRequest? request, CancellationToken ct)
    {
        RequireAccount();
        var contact = await MineAsync(id, ct);
        if (request?.PositionId is not { } positionId || !await db.Positions.AnyAsync(p => p.Id == positionId && p.UserId == Me, ct)) throw new NotFoundException("That job");
        var link = await db.Set<SavedContactJob>().FirstOrDefaultAsync(l => l.SavedContactId == id && l.PositionId == positionId, ct);
        if (request.Linked != false && link is null) db.Set<SavedContactJob>().Add(new SavedContactJob { SavedContactId = id, PositionId = positionId });
        if (request.Linked == false && link is not null) db.Set<SavedContactJob>().Remove(link);
        contact.UpdatedAt = Now;
        await db.SaveChangesAsync(ct);
        return await OneAsync(id, ct);
    }

    // ---- Finding people ----

    private IQueryable<RecruiterContact> Published => db.Set<RecruiterContact>().AsNoTracking();

    private async Task<IReadOnlyList<PublishedContactDto>> PublishedDtosAsync(IReadOnlyList<RecruiterContact> rows, CancellationToken ct)
    {
        var ids = rows.Select(r => r.Id).ToList();
        var open = await db.Set<JobContact>().AsNoTracking().Where(l => ids.Contains(l.ContactId))
            .Join(db.Set<InventoryJob>().Where(j => j.Active), l => l.InventoryJobId, j => j.Id, (l, j) => l.ContactId)
            .GroupBy(id => id).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(g => g.Key, g => g.Count, ct);
        var saved = await db.Set<SavedContact>().AsNoTracking().Where(c => c.UserId == Me && c.ContactId != null && ids.Contains(c.ContactId.Value))
            .Select(c => new { c.ContactId, c.Id }).ToListAsync(ct);
        return rows.Select(r => new PublishedContactDto(r.Id, r.Name, r.Title, r.Company, r.Kind, r.Email, r.Phone, r.ProfileUrl, r.Location, r.Industry, r.Specialization,
            r.Source, r.SourceUrl, Utc(r.FirstSeenAt), Utc(r.LastVerifiedAt), open.GetValueOrDefault(r.Id), saved.FirstOrDefault(s => s.ContactId == r.Id)?.Id)).ToList();
    }

    private async Task<IReadOnlyList<EmailContactDto>> FromEmailAsync(string? company, CancellationToken ct)
    {
        var leads = await db.Set<JobLead>().AsNoTracking().Where(l => l.UserId == Me && l.FromAddress != "").OrderByDescending(l => l.ReceivedAt).Take(200).ToListAsync(ct);
        var plain = company is null ? null : JobKeys.Company(company);
        var mine = await db.Set<SavedContact>().AsNoTracking().Where(c => c.UserId == Me && c.Email != null).Select(c => new { c.Email, c.Id }).ToListAsync(ct);
        return leads.Where(l => plain is null || (l.Company is not null && JobKeys.Company(l.Company) == plain))
            .Where(l => ContactRules.CleanEmail(l.FromAddress) is not null)
            .DistinctBy(l => l.FromAddress.ToLowerInvariant())
            .Select(l => new EmailContactDto(l.Id, l.FromName.Trim().Length > 0 ? l.FromName.Trim() : l.FromAddress, l.FromAddress.ToLowerInvariant(), l.Company, l.Title, Utc(l.ReceivedAt), l.PositionId,
                mine.FirstOrDefault(m => string.Equals(m.Email, l.FromAddress, StringComparison.OrdinalIgnoreCase))?.Id))
            .Take(30).ToList();
    }

    /// <summary>
    /// Recruiters employers published, found by employer, role, industry, what they recruit for and place; the
    /// recruiters who emailed the person; and LinkedIn searches the person can open for more. Nothing is asked of
    /// any other service, so a search costs nothing.
    /// </summary>
    public async Task<NetworkSearchDto> SearchAsync(string? company, string? role, string? industry, string? specialization, string? location, CancellationToken ct)
    {
        RequireAccount();
        string? Clean(string? v) => string.IsNullOrWhiteSpace(v) ? null : TextSanitizer.SingleLine(v)[..Math.Min(TextSanitizer.SingleLine(v).Length, 80)];
        (company, role, industry, specialization, location) = (Clean(company), Clean(role), Clean(industry), Clean(specialization), Clean(location));
        var query = Published;
        if (company is not null) query = query.Where(r => r.Company.Contains(company));
        if (industry is not null) query = query.Where(r => r.Industry != null && r.Industry.Contains(industry));
        if (specialization is not null) query = query.Where(r => r.Specialization != null && r.Specialization.Contains(specialization));
        if (location is not null) query = query.Where(r => r.Location != null && r.Location.Contains(location.Split(',')[0].Trim()));
        // A role: the contacts named on open jobs with those words in their title.
        if (role is not null)
        {
            var words = JobInventoryManager.TitleWords(role);
            var jobs = db.Set<InventoryJob>().Where(j => j.Active);
            foreach (var word in words) jobs = jobs.Where(j => j.Title.Contains(word));
            query = query.Where(r => db.Set<JobContact>().Any(l => l.ContactId == r.Id && jobs.Any(j => j.Id == l.InventoryJobId)));
        }
        var total = await query.CountAsync(ct);
        var rows = await query.OrderByDescending(r => r.LastVerifiedAt).Take(Math.Clamp(_options.SearchResults, 1, 200)).ToListAsync(ct);
        var search = new List<SearchLink>
        {
            new("Recruiters on LinkedIn", ContactRules.LinkedInSearch(company, role, location)),
            new("Hiring managers on LinkedIn", ContactRules.LinkedInSearch(company, role, location, "hiring manager")),
        };
        if (company is null) search.Add(new("Staffing agency recruiters on LinkedIn", ContactRules.LinkedInSearch(null, role, location, "staffing recruiter")));
        var industries = await db.Set<RecruiterContact>().AsNoTracking().Where(r => r.Industry != null).Select(r => r.Industry!).Distinct().OrderBy(i => i).Take(40).ToListAsync(ct);
        return new NetworkSearchDto(await PublishedDtosAsync(rows, ct), total, await FromEmailAsync(company, ct), search, industries);
    }

    /// <summary>
    /// Who to talk to about one of the person's jobs. Confirmed: the people named on its posting (found by the
    /// posting's address) and the recruiter who emailed about it. Others: contacts published for other jobs at the
    /// same employer. With them, the ones the person saved for this job, and LinkedIn searches to open.
    /// </summary>
    public async Task<JobRecruitersDto> ForPositionAsync(Guid positionId, CancellationToken ct)
    {
        RequireAccount();
        var position = await db.Positions.AsNoTracking().FirstOrDefaultAsync(p => p.Id == positionId && p.UserId == Me, ct) ?? throw new NotFoundException("That job");
        var company = position.ClientName;
        var job = position.ApplyUrl is null ? null : await db.Set<InventoryJob>().AsNoTracking().Where(j => j.ApplyUrl == position.ApplyUrl).Select(j => new { j.Id, j.Location, j.EmployerId }).FirstOrDefaultAsync(ct);
        var confirmed = job is null ? [] : await Published.Where(r => db.Set<JobContact>().Any(l => l.ContactId == r.Id && l.InventoryJobId == job.Id)).Take(10).ToListAsync(ct);
        var confirmedIds = confirmed.Select(c => c.Id).ToHashSet();
        var plain = company is null ? null : JobKeys.Company(company);
        var others = new List<RecruiterContact>();
        if (job?.EmployerId is { } employerId) others = await Published.Where(r => r.EmployerId == employerId).OrderByDescending(r => r.LastVerifiedAt).Take(40).ToListAsync(ct);
        else if (company is not null) others = (await Published.Where(r => r.Company.Contains(company)).OrderByDescending(r => r.LastVerifiedAt).Take(60).ToListAsync(ct))
            .Where(r => JobKeys.Company(r.Company) == plain).ToList();
        others = others.Where(r => !confirmedIds.Contains(r.Id)).Take(20).ToList();
        var fromEmail = (await FromEmailAsync(null, ct)).Where(e => e.PositionId == positionId || (plain is not null && e.Company is not null && JobKeys.Company(e.Company) == plain)).ToList();
        var savedIds = await db.Set<SavedContactJob>().AsNoTracking().Where(l => l.PositionId == positionId).Select(l => l.SavedContactId).ToListAsync(ct);
        var saved = await db.Set<SavedContact>().AsNoTracking().Where(c => c.UserId == Me && savedIds.Contains(c.Id)).ToListAsync(ct);
        var place = job?.Location;
        return new JobRecruitersDto(await PublishedDtosAsync(confirmed, ct), fromEmail, await PublishedDtosAsync(others, ct), await ToDtosAsync(saved, ct),
            [
                new("Recruiters for this role on LinkedIn", ContactRules.LinkedInSearch(company, position.Title, place)),
                new("Hiring managers on LinkedIn", ContactRules.LinkedInSearch(company, position.Title, place, "hiring manager")),
                new("People you may know there, for a referral", ContactRules.LinkedInSearch(company, null, null, "")),
            ], company);
    }

    // ---- Messages ----

    private async Task<OutreachDto> MessageDtoAsync(OutreachMessage m, CancellationToken ct)
    {
        var contact = await db.Set<SavedContact>().AsNoTracking().Where(c => c.Id == m.SavedContactId).Select(c => new { c.Name, c.Email }).FirstAsync(ct);
        var title = m.PositionId is null ? null : await db.Positions.AsNoTracking().Where(p => p.Id == m.PositionId && p.UserId == Me).Select(p => p.Title).FirstOrDefaultAsync(ct);
        var warnings = m.WarningsJson is null ? [] : JsonSerializer.Deserialize<List<string>>(m.WarningsJson, Json) ?? [];
        var toFill = System.Text.RegularExpressions.Regex.Matches(m.Body, @"\[[^\[\]\n]{3,80}\]").Select(x => x.Value[1..^1]).Distinct().ToList();
        return new OutreachDto(m.Id, m.SavedContactId, contact.Name, m.PositionId, title, m.Kind, m.Subject, m.Body, m.Method, m.Model, warnings, toFill,
            Utc(m.CreatedAt), Utc(m.SentAt), Utc(m.ResponseAt), m.ResponseNote, m.DraftId is not null, contact.Email);
    }

    public async Task<IReadOnlyList<OutreachDto>> MessagesAsync(Guid? contactId, CancellationToken ct)
    {
        RequireAccount();
        var rows = await db.Set<OutreachMessage>().AsNoTracking().Where(m => m.UserId == Me && (contactId == null || m.SavedContactId == contactId))
            .OrderByDescending(m => m.CreatedAt).Take(200).ToListAsync(ct);
        var list = new List<OutreachDto>();
        foreach (var m in rows) list.Add(await MessageDtoAsync(m, ct));
        return list;
    }

    /// <summary>
    /// Writes a message to a saved contact for the person to send: a LinkedIn connection note, a message, a referral
    /// request or a follow-up email, about one of their jobs or none. From their own facts only, checked like every
    /// reply. Each person has a number of AI-written messages a month; past it, or without the AI agent, the message is
    /// written plainly and says so.
    /// </summary>
    public async Task<OutreachDto> WriteAsync(Guid contactId, WriteOutreachRequest? request, CancellationToken ct)
    {
        RequireAccount();
        var contact = await MineAsync(contactId, ct);
        var kind = request?.Kind ?? "";
        if (!OutreachKinds.All.Contains(kind)) throw ValidationFailedException.For("kind", "Choose which message to write.");
        Position? position = null;
        if (request?.PositionId is { } pid) position = await db.Positions.AsNoTracking().FirstOrDefaultAsync(p => p.Id == pid && p.UserId == Me, ct) ?? throw new NotFoundException("That job");

        var (facts, _, fullName, phone, email) = await replies.FactsAsync(position, ct);
        var to = new OutreachTo(contact.Name, contact.Title, contact.Company, contact.Kind);
        var job = position is null ? null : new OutreachJob(position.Title, position.ClientName, position.Description);
        var warnings = new List<string>();
        string method = "basic", modelName = "";
        RawReply? raw = null;
        var month = new DateTime(Now.Year, Now.Month, 1, 0, 0, 0, DateTimeKind.Utc);
        var used = await db.Set<OutreachMessage>().CountAsync(m => m.UserId == Me && m.CreatedAt >= month && m.Method == "ai", ct);
        if (model.IsConfigured && used >= _options.MonthlyAiMessages)
            warnings.Add($"You have had this month's {_options.MonthlyAiMessages} AI-written messages, so this one is written plainly. Edit it to make it your own.");
        else if (model.IsConfigured && await aiBudget.AllowAsync(warnings, ct))
        {
            try
            {
                raw = await OutreachAgent.RunAsync(model, kind, to, job, facts, ct);
                (method, modelName) = ("ai", model.ModelFor(AiTasks.Reply));
            }
            catch (AiProviderException e)
            {
                await aiBudget.RefundAsync(e, ct);
                logger.LogWarning("Outreach agent failed, writing plainly instead: {Reason}", e.Message);
                warnings.Add("The AI agent was not available, so this message is written plainly. Edit it to make it your own.");
            }
        }
        raw ??= OutreachAgent.Basic(kind, to, job, facts);
        IEnumerable<string?> given = [position?.Description, position?.Title, contact.Name, contact.Company, ReplyAgent.CandidateJson(facts)];
        var finished = kind == OutreachKinds.Connection
            ? OutreachAgent.FinishConnection(raw, given)
            : ReplyRules.Finish(raw, position?.Title ?? "Introduction", fullName, phone, email, given);
        warnings.AddRange(finished.Warnings);
        var message = new OutreachMessage
        {
            Id = Guid.CreateVersion7(), UserId = Me, SavedContactId = contact.Id, PositionId = position?.Id, Kind = kind,
            Subject = kind == OutreachKinds.Connection ? null : finished.Subject, Body = finished.Body.Length <= 4_000 ? finished.Body : finished.Body[..4_000],
            Method = method, Model = modelName.Length > 0 ? modelName : null, WarningsJson = warnings.Count > 0 ? JsonSerializer.Serialize(warnings.Distinct().Take(6), Json) : null, CreatedAt = Now,
        };
        db.Set<OutreachMessage>().Add(message);
        if (position is not null && !await db.Set<SavedContactJob>().AnyAsync(l => l.SavedContactId == contact.Id && l.PositionId == position.Id, ct))
            db.Set<SavedContactJob>().Add(new SavedContactJob { SavedContactId = contact.Id, PositionId = position.Id });
        contact.UpdatedAt = Now;
        await db.SaveChangesAsync(ct);
        return await MessageDtoAsync(message, ct);
    }

    /// <summary>Records what the person did with a message: sent it, or heard back (with a note).</summary>
    public async Task<OutreachDto> UpdateMessageAsync(Guid messageId, OutreachUpdateRequest? request, CancellationToken ct)
    {
        RequireAccount();
        var message = await db.Set<OutreachMessage>().FirstOrDefaultAsync(m => m.Id == messageId && m.UserId == Me, ct) ?? throw new NotFoundException("That message");
        var contact = await MineAsync(message.SavedContactId, ct);
        if (request?.ResponseNote is { } note)
        {
            var text = TextSanitizer.MultiLine(note).Trim();
            if (text.Length > NetworkLimits.ResponseNote) throw ValidationFailedException.For("responseNote", $"The note must be {NetworkLimits.ResponseNote:N0} characters or fewer.");
            message.ResponseNote = text.Length == 0 ? null : text;
        }
        if (request?.Sent is { } sent)
        {
            message.SentAt = sent ? message.SentAt ?? Now : null;
            if (sent)
            {
                contact.LastContactedAt = Now;
                if (contact.Stage == ContactStages.Saved) contact.Stage = "contacted";
            }
        }
        if (request?.Responded is { } responded)
        {
            message.ResponseAt = responded ? message.ResponseAt ?? Now : null;
            if (responded && contact.Stage is ContactStages.Saved or "contacted") contact.Stage = "replied";
        }
        contact.UpdatedAt = Now;
        await db.SaveChangesAsync(ct);
        return await MessageDtoAsync(message, ct);
    }

    public async Task DeleteMessageAsync(Guid messageId, CancellationToken ct)
    {
        RequireAccount();
        db.Set<OutreachMessage>().Remove(await db.Set<OutreachMessage>().FirstOrDefaultAsync(m => m.Id == messageId && m.UserId == Me, ct) ?? throw new NotFoundException("That message"));
        await db.SaveChangesAsync(ct);
    }

    /// <summary>
    /// Puts an email message in the person's own Gmail as a draft, to the contact's address, with the resume that goes
    /// with the job attached. Nothing is sent. Needs Gmail connected with drafts allowed and an address for the contact.
    /// </summary>
    public async Task<OutreachDto> DraftAsync(Guid messageId, CancellationToken ct)
    {
        RequireAccount();
        var message = await db.Set<OutreachMessage>().FirstOrDefaultAsync(m => m.Id == messageId && m.UserId == Me, ct) ?? throw new NotFoundException("That message");
        if (message.Kind == OutreachKinds.Connection) throw new StateConflictException("not_an_email", "A connection note is sent on LinkedIn, not by email: copy it there.");
        var contact = await MineAsync(message.SavedContactId, ct);
        if (contact.Email is null) throw new StateConflictException("no_address", "Add the contact's email address first: none is known for them.");
        var settings = await intake.SettingsAsync(Me, ct);
        if (settings.GmailToken is null || !settings.GmailCanDraft)
            throw new StateConflictException("gmail_not_ready", settings.GmailToken is null ? "Connect Gmail on Job emails first, and allow drafts." : "Connect Gmail again on Job emails and allow drafts.");
        DraftAttachment? attachment = null;
        var position = message.PositionId is null ? null : await db.Positions.AsNoTracking().FirstOrDefaultAsync(p => p.Id == message.PositionId && p.UserId == Me, ct);
        var (_, resume, _, _, _) = await replies.FactsAsync(position, ct);
        if (resume is not null)
        {
            var file = await downloads.DownloadAsync(resume.Id, DownloadFormats.Word, ct);
            attachment = new DraftAttachment(file.FileName, file.ContentType, file.Bytes);
        }
        try
        {
            message.DraftId = await gmail.CreateDraftAsync(vault.Open(settings.GmailToken), new DraftEmail(contact.Email, message.Subject ?? "Hello", message.Body, null, null, attachment), ct);
        }
        catch (GmailException e)
        {
            if (e.Reconnect) (settings.GmailProblem, settings.GmailCanDraft) = ("Google no longer accepts the connection. Connect Gmail again.", false);
            await db.SaveChangesAsync(ct);
            throw new StateConflictException("draft_failed", "The draft could not be put in Gmail just now. Copy the message instead.");
        }
        catch (CryptographicException)
        {
            throw new StateConflictException("draft_failed", "The Gmail connection can no longer be read. Connect Gmail again on Job emails.");
        }
        await db.SaveChangesAsync(ct);
        return await MessageDtoAsync(message, ct);
    }

    // ---- Reminders ----

    public async Task<IReadOnlyList<ReminderDto>> RemindersAsync(bool includeDone, CancellationToken ct)
    {
        RequireAccount();
        return await db.Set<ContactReminder>().AsNoTracking().Where(r => r.UserId == Me && (includeDone || r.DoneAt == null))
            .Join(db.Set<SavedContact>(), r => r.SavedContactId, c => c.Id, (r, c) => new { r, c.Name }).OrderBy(x => x.r.DoneAt != null).ThenBy(x => x.r.DueAt).Take(200)
            .Select(x => new ReminderDto(x.r.Id, x.r.SavedContactId, x.Name, DateTime.SpecifyKind(x.r.DueAt, DateTimeKind.Utc), x.r.Note, x.r.DoneAt == null ? null : DateTime.SpecifyKind(x.r.DoneAt.Value, DateTimeKind.Utc)))
            .ToListAsync(ct);
    }

    public async Task<ReminderDto> AddReminderAsync(Guid contactId, ReminderRequest? request, CancellationToken ct)
    {
        RequireAccount();
        var contact = await MineAsync(contactId, ct);
        var note = TextSanitizer.SingleLine(request?.Note);
        var errors = new Dictionary<string, string[]>();
        if (note.Length is 0 or > NetworkLimits.ReminderNote) errors["note"] = [$"Say what to do, in {NetworkLimits.ReminderNote} characters or fewer."];
        if (request?.DueAt is not { } due || due.ToUniversalTime() < Now.AddDays(-1) || due.ToUniversalTime() > Now.AddYears(2)) errors["dueAt"] = ["Choose a date from today on."];
        if (errors.Count > 0) throw new ValidationFailedException(errors);
        var reminder = new ContactReminder { Id = Guid.CreateVersion7(), UserId = Me, SavedContactId = contact.Id, DueAt = request!.DueAt!.Value.ToUniversalTime(), Note = note, CreatedAt = Now };
        db.Set<ContactReminder>().Add(reminder);
        await db.SaveChangesAsync(ct);
        return new ReminderDto(reminder.Id, contact.Id, contact.Name, Utc(reminder.DueAt), reminder.Note, null);
    }

    public async Task<ReminderDto> CompleteReminderAsync(Guid id, bool done, CancellationToken ct)
    {
        RequireAccount();
        var reminder = await db.Set<ContactReminder>().FirstOrDefaultAsync(r => r.Id == id && r.UserId == Me, ct) ?? throw new NotFoundException("That reminder");
        reminder.DoneAt = done ? reminder.DoneAt ?? Now : null;
        await db.SaveChangesAsync(ct);
        var name = await db.Set<SavedContact>().Where(c => c.Id == reminder.SavedContactId).Select(c => c.Name).FirstAsync(ct);
        return new ReminderDto(reminder.Id, reminder.SavedContactId, name, Utc(reminder.DueAt), reminder.Note, Utc(reminder.DoneAt));
    }

    public async Task DeleteReminderAsync(Guid id, CancellationToken ct)
    {
        RequireAccount();
        db.Set<ContactReminder>().Remove(await db.Set<ContactReminder>().FirstOrDefaultAsync(r => r.Id == id && r.UserId == Me, ct) ?? throw new NotFoundException("That reminder"));
        await db.SaveChangesAsync(ct);
    }
}
