using System.Security.Cryptography;
using System.Text.RegularExpressions;
using CareerStudio.Modules.Ai.ExternalServices;
using CareerStudio.Modules.Identity.ExternalServices;
using CareerStudio.Modules.Inbox.BusinessObjects;
using CareerStudio.Modules.Inbox.DataObjects;
using CareerStudio.Modules.Inbox.ExternalServices;
using CareerStudio.Modules.Resumes.BusinessObjects;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Inbox.Managers;

public sealed class MailOptions
{
    /// <summary>The domain forwarded mail is received on, such as in.example.com. Empty: this copy cannot receive mail.</summary>
    public string InboundDomain { get; set; } = "";
    /// <summary>What the receiving service must send with each email it hands over. Empty: nothing is accepted.</summary>
    public string InboundSecret { get; set; } = "";
    /// <summary>What the scheduler must send to start the morning run. Empty: it cannot be started from outside.</summary>
    public string RunSecret { get; set; } = "";
    /// <summary>
    /// The key the Gmail permissions are sealed with before they are stored: any secret of 32 characters or more,
    /// kept outside the database (in the key vault). Empty: the application's ordinary data-protection keys are used.
    /// </summary>
    public string TokenKey { get; set; } = "";
    /// <summary>True when something starts the morning run each day. Without it there is no morning email to offer.</summary>
    public bool MorningRun { get; set; }
    /// <summary>Where the application is reached, for the address Google sends the person back to. Empty: the address emails link to.</summary>
    public string PublicUrl { get; set; } = "";
    /// <summary>Emails the AI reads for one account in a day (UTC). Past it the built-in rules decide.</summary>
    public int DailyReadsPerAccount { get; set; } = 40;
    /// <summary>Forwarded emails taken for one account in a day (UTC). Past it they are dropped.</summary>
    public int DailyReceivedPerAccount { get; set; } = 100;
    /// <summary>How many emails one look at a Gmail inbox reads.</summary>
    public int GmailMessagesPerCheck { get; set; } = 25;
    /// <summary>How far back the first look at a newly connected Gmail inbox goes.</summary>
    public int FirstCheckDays { get; set; } = 2;
    /// <summary>Looks at Gmail the person may ask for in a day, beside the morning one.</summary>
    public int ManualChecksPerDay { get; set; } = 5;
    /// <summary>How many accounts one morning run handles.</summary>
    public int AccountsPerRun { get; set; } = 200;

    /// <summary>
    /// A setting as given, or empty when it was never given. Hosting stores "not-configured" for a secret that
    /// has no value yet; that must never be taken for a real one.
    /// </summary>
    public static string Given(string? value) => value?.Trim() is { Length: > 0 } v && v != "not-configured" ? v : "";
}

/// <summary>
/// Taking mail in, for an account that is not the caller: forwarded mail handed over by the receiving service,
/// a look at a connected Gmail inbox, and the morning run. Nothing here trusts the email: it is read as text,
/// and only an email recognised as a job requirement leaves anything behind.
/// </summary>
public sealed partial class MailIntake(
    CareerStudioDbContext db, IAgentModel model, IGmailClient gmail, IEmailSender sender, IOptions<MailOptions> options, IOptions<EmailOptions> emailOptions,
    TokenVault vault, TimeProvider clock, ILogger<MailIntake> logger)
{
    private readonly MailOptions _options = options.Value;
    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    public string? PublicUrl => (MailOptions.Given(_options.PublicUrl).Length > 0 ? _options.PublicUrl.Trim() : emailOptions.Value.PublicUrl) is { Length: > 0 } url ? url.TrimEnd('/') : null;

    public string? ForwardAddressOf(MailSettings settings) =>
        MailOptions.Given(_options.InboundDomain).Length > 0 && MailOptions.Given(_options.InboundSecret).Length >= 16 ? $"{settings.ForwardKey}@{MailOptions.Given(_options.InboundDomain).ToLowerInvariant()}" : null;

    /// <summary>The account's mail settings, made the first time they are asked for.</summary>
    public async Task<MailSettings> SettingsAsync(Guid userId, CancellationToken ct)
    {
        var settings = await db.Set<MailSettings>().FirstOrDefaultAsync(s => s.UserId == userId, ct);
        if (settings is not null) return settings;
        settings = new MailSettings { UserId = userId, ForwardKey = NewKey(), CreatedAt = Now };
        db.Set<MailSettings>().Add(settings);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // Asked for twice at once: the other one made it.
            db.Entry(settings).State = EntityState.Detached;
            settings = await db.Set<MailSettings>().FirstAsync(s => s.UserId == userId, ct);
        }
        return settings;
    }

    // Sixteen letters and digits chosen at random: about eighty bits, which cannot be guessed.
    private static string NewKey()
    {
        const string alphabet = "abcdefghijklmnopqrstuvwxyz234567";
        return string.Create(16, 0, (span, _) =>
        {
            Span<byte> bytes = stackalloc byte[16];
            RandomNumberGenerator.Fill(bytes);
            for (var i = 0; i < span.Length; i++) span[i] = alphabet[bytes[i] % alphabet.Length];
        });
    }

    private void Today(MailSettings settings)
    {
        var day = DateOnly.FromDateTime(Now);
        if (settings.CountDay == day) return;
        settings.CountDay = day;
        settings.ReadsToday = settings.ReceivedToday = settings.ChecksToday = 0;
    }

    /// <summary>
    /// Takes an email the receiving service hands over. It belongs to whoever owns the forwarding address it was
    /// sent to; one sent to an address nobody has is dropped. Returns whether a job requirement was kept.
    /// </summary>
    public async Task<bool> ReceiveForwardAsync(InboundEmailRequest request, CancellationToken ct)
    {
        var domain = MailOptions.Given(_options.InboundDomain).ToLowerInvariant();
        if (domain.Length == 0) return false;
        var key = Addresses().Matches(request.To ?? "").Select(m => m.Value.ToLowerInvariant()).Where(a => a.EndsWith("@" + domain, StringComparison.Ordinal)).Select(a => a[..a.IndexOf('@')]).FirstOrDefault();
        if (key is null || key.Length > 32) return false;
        var settings = await db.Set<MailSettings>().FirstOrDefaultAsync(s => s.ForwardKey == key, ct);
        if (settings is null) return false;

        Today(settings);
        if (settings.ReceivedToday >= _options.DailyReceivedPerAccount)
        {
            logger.LogWarning("Forwarded mail dropped: an account has reached its daily number.");
            return false;
        }
        settings.ReceivedToday++;

        var (name, address) = RequirementRules.Sender(request.From);
        var subject = RequirementRules.Cut(TextSanitizer.SingleLine(request.Subject), RequirementRules.MaxSubject);
        var body = request.Text is { } text && text.Trim().Length > 0 ? text : request.Html is { Length: > 0 } html ? RequirementRules.TextOfHtml(html) : "";
        if (body.Length > RequirementRules.MaxBody) body = body[..RequirementRules.MaxBody];

        // Gmail's own check that this address agrees to be forwarded to: keep the code and link for the person.
        if (RequirementRules.ForwardConfirmation(address, subject, body) is { } confirm)
        {
            (settings.ForwardConfirmCode, settings.ForwardConfirmLink, settings.ForwardConfirmAt) = (confirm.Code, confirm.Link, Now);
            await db.SaveChangesAsync(ct);
            return false;
        }

        var received = DateTimeOffset.TryParse(request.Date, out var at) && at.UtcDateTime <= Now.AddHours(1) ? at.UtcDateTime : Now;
        var found = await ProcessAsync(settings, new IncomingEmail(name, address, subject, body, received, RequirementRules.KeyOf(request.MessageId, address, subject, received)), "forward", ct);
        await db.SaveChangesAsync(ct);
        return found;
    }

    /// <summary>
    /// Reads one email and keeps it if it is a job requirement. The AI decides when it is set up and the account
    /// has readings left today; otherwise the built-in rules do. The caller saves.
    /// </summary>
    public async Task<bool> ProcessAsync(MailSettings settings, IncomingEmail email, string source, CancellationToken ct)
    {
        if (await db.Set<JobLead>().AnyAsync(l => l.UserId == settings.UserId && l.MessageKey == email.MessageKey, ct)) return false;
        // Nothing in it suggests a job: it is not worth a reading, and nothing of it is kept.
        if (RequirementRules.Score(email.Subject, RequirementRules.CleanBody(email.Body)) == 0) return false;

        ReadRequirement? read = null;
        var byAi = false;
        Today(settings);
        if (model.IsConfigured && settings.ReadsToday < _options.DailyReadsPerAccount)
        {
            try
            {
                settings.ReadsToday++;
                read = RequirementRules.Enforce(await RequirementAgent.RunAsync(model, email, ct), email);
                byAi = true;
            }
            catch (AiProviderException e)
            {
                settings.ReadsToday--;
                logger.LogWarning("An email could not be read by the AI, the rules were used: {Reason}", e.Message);
            }
        }
        if (!byAi) read = RequirementRules.Read(email);
        if (read is null) return false;

        db.Set<JobLead>().Add(new JobLead
        {
            Id = Guid.CreateVersion7(), UserId = settings.UserId, Source = source, MessageKey = email.MessageKey,
            FromName = email.FromName, FromAddress = email.FromAddress, Subject = email.Subject, ReceivedAt = email.ReceivedAt,
            Title = read.Title, Company = read.Company, Location = read.Location, Terms = read.Terms, Description = read.Description, Method = read.Method,
            Status = LeadStatus.New, CreatedAt = Now,
        });
        return true;
    }

    /// <summary>
    /// Looks at the connected Gmail inbox for mail since the last look. If Google no longer accepts the
    /// permission, the connection is marked as needing to be made again and nothing is read. The caller saves.
    /// </summary>
    public async Task<MailCheckDto> CheckGmailAsync(MailSettings settings, CancellationToken ct)
    {
        if (settings.GmailToken is null || !gmail.IsConfigured) return new MailCheckDto(0, 0);
        string token;
        try
        {
            token = vault.Open(settings.GmailToken);
        }
        catch (CryptographicException)
        {
            settings.GmailProblem = "The connection can no longer be read. Connect Gmail again.";
            return new MailCheckDto(0, 0);
        }

        var since = settings.GmailCheckedAt ?? Now.AddDays(-Math.Clamp(_options.FirstCheckDays, 1, 7));
        IReadOnlyList<GmailMessage> messages;
        try
        {
            messages = await gmail.RecentAsync(token, since, _options.GmailMessagesPerCheck, ct);
        }
        catch (GmailException e)
        {
            settings.GmailProblem = e.Reconnect ? "Google no longer accepts the connection. Connect Gmail again." : "Gmail could not be read the last time. It will be tried again.";
            return new MailCheckDto(0, 0);
        }

        var found = 0;
        foreach (var message in messages)
        {
            var (name, address) = RequirementRules.Sender(message.From);
            var subject = RequirementRules.Cut(TextSanitizer.SingleLine(message.Subject), RequirementRules.MaxSubject);
            var body = message.Text.Length > RequirementRules.MaxBody ? message.Text[..RequirementRules.MaxBody] : message.Text;
            if (await ProcessAsync(settings, new IncomingEmail(name, address, subject, body, message.ReceivedAt, RequirementRules.KeyOf("gmail:" + message.Id, address, subject, message.ReceivedAt)), "gmail", ct)) found++;
        }
        settings.GmailCheckedAt = Now;
        settings.GmailProblem = null;
        return new MailCheckDto(messages.Count, found);
    }

    /// <summary>The skills in the person's profile that each requirement names, for showing beside it.</summary>
    public async Task<IReadOnlyDictionary<Guid, IReadOnlyList<string>>> SkillsNamedAsync(Guid userId, IReadOnlyList<JobLead> leads, CancellationToken ct)
    {
        var skills = await db.Profiles.AsNoTracking().Where(p => p.UserId == userId).SelectMany(p => p.Skills)
            .OrderByDescending(s => s.IsTopStrength).ThenBy(s => s.Position).Select(s => s.Name).ToListAsync(ct);
        return leads.ToDictionary(l => l.Id, l => (IReadOnlyList<string>)skills.Where(s => Names(l.Title + "\n" + l.Description, s)).Take(5).ToList());
    }

    private static bool Names(string text, string skill) =>
        skill.Trim().Length > 0 && Regex.IsMatch(text, $@"(?<![A-Za-z0-9]){Regex.Escape(skill.Trim())}(?![A-Za-z0-9])", RegexOptions.IgnoreCase);

    /// <summary>
    /// The morning run, started by the scheduler: for each account whose morning it now is and which has not had
    /// today's run, look at Gmail if it is connected, then email what was found since the last email. An account
    /// with nothing new gets no email. Returns how many accounts were handled and how many emails went out.
    /// </summary>
    public async Task<(int Ran, int Sent)> RunDueAsync(CancellationToken ct)
    {
        var candidates = await db.Set<MailSettings>().Where(s => s.DigestOn).OrderBy(s => s.DigestRanOn).Take(Math.Clamp(_options.AccountsPerRun, 1, 1000)).ToListAsync(ct);
        var (ran, sent) = (0, 0);
        foreach (var settings in candidates)
        {
            var local = LocalNow(settings.TimeZone);
            var today = DateOnly.FromDateTime(local);
            if (settings.DigestRanOn == today || local.Hour < settings.DigestHour) continue;
            ran++;
            try
            {
                await CheckGmailAsync(settings, ct);
                settings.DigestRanOn = today;
                await db.SaveChangesAsync(ct);

                var leads = await db.Set<JobLead>().Where(l => l.UserId == settings.UserId && l.Status == LeadStatus.New && l.DigestedAt == null).OrderByDescending(l => l.ReceivedAt).ToListAsync(ct);
                if (leads.Count == 0 || !sender.IsConfigured || PublicUrl is null) continue;
                var to = await db.Users.AsNoTracking().Where(u => u.Id == settings.UserId).Select(u => u.Email).FirstOrDefaultAsync(ct);
                if (string.IsNullOrWhiteSpace(to)) continue;
                if (!await sender.SendAsync(MailDigest.Build(to, PublicUrl, leads, await SkillsNamedAsync(settings.UserId, leads, ct)), ct)) continue;
                foreach (var lead in leads) lead.DigestedAt = Now;
                await db.SaveChangesAsync(ct);
                sent++;
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                // One account's trouble does not stop the others.
                logger.LogError("The morning run failed for an account: {Type}", e.GetType().Name);
                db.ChangeTracker.Clear();
            }
        }
        return (ran, sent);
    }

    public DateTime LocalNow(string timeZone) =>
        TimeZoneInfo.TryFindSystemTimeZoneById(timeZone, out var zone) ? TimeZoneInfo.ConvertTimeFromUtc(Now, zone) : Now;

    [GeneratedRegex(@"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+")] private static partial Regex Addresses();
}
