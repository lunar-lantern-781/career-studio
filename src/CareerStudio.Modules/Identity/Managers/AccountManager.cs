using Microsoft.Extensions.DependencyInjection;
using System.Security.Cryptography;
using CareerStudio.Modules.Identity.BusinessObjects;
using CareerStudio.Modules.Identity.DataObjects;
using CareerStudio.Modules.Identity.ExternalServices;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Identity.Managers;

public sealed class AccountOptions
{
    /// <summary>"Accounts" when people sign in (ADR 0023).</summary>
    public string Mode { get; set; } = "";

    /// <summary>Whether anyone may create an account. When false, only existing accounts can sign in.</summary>
    public bool RegistrationOpen { get; set; } = true;

    /// <summary>
    /// Whether an account may be made with just an email address and a password, with no proof the address is
    /// the person's. Left unset, that is allowed only where email cannot be sent (there is then no other way).
    /// Where email can be sent, accounts are made from an emailed link; setting this to true there re-opens the
    /// way in that asks for no proof, and is for tests of accounts made before the emailed link existed.
    /// </summary>
    public bool? PasswordRegistration { get; set; }

    /// <summary>
    /// On the computer where the app ran without a sign-in, the first account created takes over what was saved
    /// there. Development only: on a server the first visitor would otherwise receive someone else's data.
    /// </summary>
    public bool FirstAccountTakesLocalData { get; set; }

    /// <summary>The account that may see app-wide figures (what the AI has cost). Empty: nobody on a copy with accounts.</summary>
    public string OwnerEmail { get; set; } = "";

    public int MaxFailedSignIns { get; set; } = 5;
    public int LockMinutes { get; set; } = 15;
}

/// <summary>Trying the app without an account (ADR 0028).</summary>
public sealed class GuestOptions
{
    public bool Enabled { get; set; } = true;
    /// <summary>Free tries that may start from one network address in a day.</summary>
    public int PerAddressPerDay { get; set; } = 1;
    /// <summary>Jobs one free try may make, and so tailored resumes.</summary>
    public int JobsPerGuest { get; set; } = 2;
    /// <summary>AI runs one free try may use in all: enough for each of its jobs to read a resume, analyse the job, research the client and tailor, with a retry.</summary>
    public int AiRunsPerGuest { get; set; } = 12;
    /// <summary>AI runs all free tries together may use in a day.</summary>
    public int DailyAiRuns { get; set; } = 30;
    /// <summary>
    /// Hours a free try lasts. After that its session stops working at once, so its work can no longer be
    /// reached, and the work itself is deleted the next time a free try starts or an account is begun.
    /// </summary>
    public int KeepHours { get; set; } = 24;
}

/// <summary>Accounts that sign in with an email address and a password (ADR 0023).</summary>
public sealed class AccountManager(
    CareerStudioDbContext db, IOptions<AccountOptions> options, IEmailSender email, IEmailQueue queue, IOptions<EmailOptions> emailOptions,
    IOptions<GuestOptions> guestOptions, TimeProvider clock, ILogger<AccountManager> logger)
{
    public const string AccountRequired = "account_required";
    private readonly GuestOptions _guests = guestOptions.Value;

    public static bool IsGuest(User u) => u.AuthProviderId.StartsWith("guest:", StringComparison.Ordinal);

    /// <summary>Whether a visitor may try the app without an account on this copy.</summary>
    public bool GuestsAllowed => _guests.Enabled && _options.Mode == "Accounts";

    /// <summary>How many jobs a free try may make.</summary>
    public int GuestJobs => Math.Max(1, _guests.JobsPerGuest);

    /// <summary>Whether a free try has made all the jobs it may.</summary>
    public async Task<bool> GuestUsedAsync(Guid id, CancellationToken ct) => await db.Positions.CountAsync(p => p.UserId == id, ct) >= GuestJobs;

    /// <summary>
    /// Starts a free try: a temporary user with no email address and no password, known only by its session.
    /// One may start from a network address per day; <paramref name="address"/> is hashed with the day and
    /// never stored as it is.
    /// </summary>
    public async Task<User> StartGuestAsync(string address, CancellationToken ct)
    {
        if (!GuestsAllowed) throw new AccountException(403, AccountRequired, "Create an account to use Career Studio.");

        var day = DateOnly.FromDateTime(Now);
        var key = GuestAddressKey(day, address);
        var visit = await db.Set<GuestVisit>().FirstOrDefaultAsync(v => v.AddressKey == key && v.Day == day, ct);
        // A day is 24 hours, not "until midnight": tries from late yesterday still count until they are a day old.
        var yesterday = day.AddDays(-1);
        var yesterdayKey = GuestAddressKey(yesterday, address);
        var since = Now.AddHours(-24);
        var recent = (visit?.Count ?? 0) + await db.Set<GuestVisit>()
            .Where(v => v.AddressKey == yesterdayKey && v.Day == yesterday && v.LastAt > since).SumAsync(v => v.Count, ct);
        if (recent >= _guests.PerAddressPerDay)
            throw new AccountException(403, AccountRequired, "The free try has already been used. Create an account to carry on: it is free.");
        if (visit is null) db.Set<GuestVisit>().Add(visit = new GuestVisit { AddressKey = key, Day = day });
        visit.Count++;
        visit.LastAt = Now;

        var user = new User { Id = Guid.CreateVersion7(), CreatedAt = Now, SecurityStamp = NewStamp(), LastSignInAt = Now };
        user.Email = $"guest-{user.Id:N}@guest.invalid";
        user.AuthProviderId = $"guest:{user.Id:N}";
        db.Users.Add(user);
        await db.SaveChangesAsync(ct);
        // The start of the key (not the address) is logged so that it can be checked the app sees each visitor's own address.
        logger.LogInformation("Free try {UserId} started (address key {Key})", user.Id, key[..8]);

        await RemoveOldGuestsAsync(ct);
        return user;
    }

    public int GuestKeepHours => _guests.KeepHours;

    /// <summary>What is kept in place of a visitor's network address: a hash of the day and the address.</summary>
    public static string GuestAddressKey(DateOnly day, string address) =>
        Convert.ToHexString(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes($"{day:yyyy-MM-dd}|{address}")));

    /// <summary>
    /// The profile's skill usage and project links point at rows the database will not cascade into (the same row
    /// cannot be reached by two cascade paths), so they are removed first; the rest goes with the profile (ADR 0054).
    /// </summary>
    private async Task RemoveProfileRecordsAsync(IQueryable<Guid> profileIds, CancellationToken ct)
    {
        await db.ProfileExperienceSkills.Where(x => db.ProfileExperiences.Any(e => e.Id == x.ExperienceId && profileIds.Contains(e.ProfileId))).ExecuteDeleteAsync(ct);
        await db.ProfileProjectSkills.Where(x => db.ProfileProjects.Any(p => p.Id == x.ProjectId && profileIds.Contains(p.ProfileId))).ExecuteDeleteAsync(ct);
        await db.ProfileProjects.Where(p => profileIds.Contains(p.ProfileId)).ExecuteDeleteAsync(ct);
        await db.ProfileExperiences.Where(e => profileIds.Contains(e.ProfileId)).ExecuteDeleteAsync(ct);
    }

    /// <summary>A free try's work is not kept: once its time is up the temporary user and everything under it goes.</summary>
    public async Task RemoveOldGuestsAsync(CancellationToken ct)
    {
        try
        {
            var before = Now.AddHours(-_guests.KeepHours);
            var old = db.Users.Where(u => u.AuthProviderId.StartsWith("guest:") && u.CreatedAt < before).Select(u => u.Id);
            await db.ExportJobs.Where(j => old.Contains(j.UserId)).ExecuteDeleteAsync(ct);
            await RemoveProfileRecordsAsync(db.Profiles.Where(p => old.Contains(p.UserId)).Select(p => p.Id), ct);
            // A free try cannot send, but the audit has no foreign key: never leave rows of a user that is gone.
            await db.Set<Inbox.DataObjects.ReplySendAudit>().Where(a => old.Contains(a.UserId)).ExecuteDeleteAsync(ct);
            var removed = await db.Users.Where(u => u.AuthProviderId.StartsWith("guest:") && u.CreatedAt < before).ExecuteDeleteAsync(ct);
            var oldDay = DateOnly.FromDateTime(Now.AddDays(-2));
            await db.Set<GuestVisit>().Where(v => v.Day < oldDay).ExecuteDeleteAsync(ct);
            if (removed > 0) logger.LogInformation("Removed {Count} free tries older than {Hours} hours", removed, _guests.KeepHours);
        }
        catch (Exception e) when (e is DbUpdateException or System.Data.Common.DbException)
        {
            logger.LogWarning("Old free tries could not be removed this time: {Reason}", e.GetType().Name);
        }
    }

    private const string BadLink = "This link has expired or was already used. Ask for a new one.";
    private static readonly TimeSpan BetweenEmails = TimeSpan.FromMinutes(1);

    /// <summary>One text for every sign-in refusal (wrong password, no account, locked): a different one would reveal whether an account exists.</summary>
    private string WrongCredentials => $"The email or password is not right. After several wrong tries, sign-in is paused for {_options.LockMinutes} minutes. If you are sure of both, wait and try again, or set a new password.";

    /// <summary>Minutes left on a lock, rounded up, for a person who is already signed in (so nothing about accounts is given away).</summary>
    internal static string LockedText(DateTime until, DateTime now) =>
        $"Too many wrong passwords. Try again in {MinutesLeft(until, now)} {(MinutesLeft(until, now) == 1 ? "minute" : "minutes")}, or reset your password from Sign in.";

    internal static int MinutesLeft(DateTime until, DateTime now) => Math.Max(1, (int)Math.Ceiling((until - now).TotalMinutes));
    private static readonly PasswordHasher<User> Hasher = new();
    // Checked when the address is unknown, so that an unknown address takes as long to refuse as a wrong password.
    private static readonly string DecoyHash = Hasher.HashPassword(new User(), Guid.NewGuid().ToString());

    private readonly AccountOptions _options = options.Value;
    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    public bool RegistrationOpen => _options.RegistrationOpen;

    /// <summary>
    /// Whether an account must confirm its email address before using the AI features. Only where people sign
    /// in and email can actually be sent: otherwise nobody could ever confirm.
    /// </summary>
    public bool VerificationRequired => _options.Mode == "Accounts" && email.IsConfigured;

    public bool CanSendEmail => email.IsConfigured;

    /// <summary>Whether this account is the owner's. Without accounts the one person using the app is the owner.</summary>
    public async Task<bool> IsOwnerAsync(Guid id, CancellationToken ct)
    {
        if (_options.Mode != "Accounts") return true;
        var owner = AccountRules.NormalizeEmail(_options.OwnerEmail);
        return owner.Length > 0 && await db.Users.AnyAsync(u => u.Id == id && u.Email == owner && (u.EmailVerifiedAt != null || !email.IsConfigured), ct);
    }

    public async Task<bool> NeedsVerificationAsync(Guid id, CancellationToken ct) =>
        VerificationRequired && await db.Users.AnyAsync(u => u.Id == id && u.EmailVerifiedAt == null && !u.AuthProviderId.StartsWith("guest:"), ct);

    public Task<User?> FindAsync(Guid id, CancellationToken ct) => db.Users.AsNoTracking().FirstOrDefaultAsync(u => u.Id == id, ct);

    /// <summary>Whether a session opened with this stamp is still good: the account exists and its password has not changed since.</summary>
    /// <summary>Kept for a session that was signed out, until the session would have ended anyway.</summary>
    public const string EndedSession = "signed-out";
    public const int EndedSessionDays = 31;

    /// <summary>Ends one session: from now on its cookie is refused, in this browser and in any copy of it.</summary>
    public async Task EndSessionAsync(Guid id, string session, CancellationToken ct)
    {
        var hash = Hash($"{EndedSession}:{id:N}:{session}");
        if (await db.Set<AccountToken>().AnyAsync(t => t.TokenHash == hash, ct)) return;
        // Those long past the longest life of a session are no longer needed.
        await db.Set<AccountToken>().Where(t => t.Purpose == EndedSession && t.ExpiresAt < Now).ExecuteDeleteAsync(ct);
        db.Set<AccountToken>().Add(new AccountToken { Id = Guid.CreateVersion7(), UserId = id, Purpose = EndedSession, TokenHash = hash, CreatedAt = Now, ExpiresAt = Now.AddDays(EndedSessionDays) });
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException) { /* signed out twice at once, or the account has just been deleted: either way it is ended */ }
    }

    public async Task<bool> IsCurrentAsync(Guid id, string? stamp, string session, CancellationToken ct)
    {
        var ended = Hash($"{EndedSession}:{id:N}:{session}");
        var user = await db.Users.AsNoTracking().Where(u => u.Id == id)
            .Select(u => new { u.SecurityStamp, u.AuthProviderId, u.CreatedAt, Ended = db.Set<AccountToken>().Any(t => t.TokenHash == ended) }).FirstOrDefaultAsync(ct);
        if (user is null || user.Ended || string.IsNullOrEmpty(user.SecurityStamp) || user.SecurityStamp != stamp) return false;
        // A free try is over when its time is up, whether or not its work has been cleared away yet.
        return !user.AuthProviderId.StartsWith("guest:", StringComparison.Ordinal) || user.CreatedAt > Now.AddHours(-_guests.KeepHours);
    }

    public async Task<User> RegisterAsync(string? email, string? password, CancellationToken ct)
    {
        if (!_options.RegistrationOpen)
            throw new AccountException(403, "registration_closed", "New accounts are closed here. If you already have an account, sign in.");
        // Where email can be sent, an account is made from an emailed link (SignUpAsync), which proves the address
        // is the person's. This way in asks for no proof, so it is only for a copy that cannot send email.
        if (!(_options.PasswordRegistration ?? !SignupByEmail))
            throw new AccountException(403, "signup_by_email", "Create your account from the sign-up page: we email you a link to finish it.");

        var address = AccountRules.NormalizeEmail(email);
        var errors = new Dictionary<string, string[]>();
        if (AccountRules.EmailProblem(address) is { } emailProblem) errors["email"] = [emailProblem];
        if (AccountRules.PasswordProblem(password, address) is { } passwordProblem) errors["password"] = [passwordProblem];
        if (errors.Count > 0) throw new ValidationFailedException(errors);

        if (await db.Users.AnyAsync(u => u.Email == address, ct)) throw Taken();

        // The person who used the app before it had a sign-in keeps their work: the first account takes it over.
        User? user = null;
        if (_options.FirstAccountTakesLocalData)
            user = await db.Users.FirstOrDefaultAsync(u => u.Id == DatabaseInitializer.LocalUserId && u.PasswordHash == null, ct);
        var tookLocalData = user is not null;
        if (user is null)
        {
            user = new User { Id = Guid.CreateVersion7(), CreatedAt = Now };
            db.Users.Add(user);
        }

        user.Email = address;
        user.AuthProviderId = $"password:{user.Id:N}";
        user.PasswordHash = Hasher.HashPassword(user, password!);
        user.SecurityStamp = NewStamp();
        user.LastSignInAt = Now;
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // Two registrations for one address at the same moment: the unique index lets one through.
            throw Taken();
        }
        logger.LogInformation("Account {UserId} created (took over local data: {TookLocalData})", user.Id, tookLocalData);
        await SendLinkAsync(user, AccountToken.Verify, ct);
        return user;
    }

    /// <summary>Checks an email and password. Repeated wrong passwords lock the account for a while.</summary>
    public async Task<User> VerifyAsync(string? email, string? password, CancellationToken ct)
    {
        var address = AccountRules.NormalizeEmail(email);
        password ??= "";
        if (address.Length == 0 || password.Length == 0 || address.Length > AccountRules.MaxEmail || password.Length > AccountRules.MaxPassword)
            throw new AccountException(401, "invalid_credentials", WrongCredentials);

        var user = await db.Users.FirstOrDefaultAsync(u => u.Email == address, ct);
        if (user?.PasswordHash is null)
        {
            Hasher.VerifyHashedPassword(new User(), DecoyHash, password);
            throw new AccountException(401, "invalid_credentials", WrongCredentials);
        }

        // While an account is locked every try is refused with the same words as a wrong password, right or wrong:
        // a different answer would tell a stranger that the address has an account, and whether a guess was right.
        if (user.LockedUntil is { } until && until > Now)
        {
            Hasher.VerifyHashedPassword(user, user.PasswordHash, password);
            throw new AccountException(401, "invalid_credentials", WrongCredentials);
        }

        var result = Hasher.VerifyHashedPassword(user, user.PasswordHash, password);
        if (result == PasswordVerificationResult.Failed)
        {
            user.FailedSignIns++;
            if (user.FailedSignIns >= _options.MaxFailedSignIns)
            {
                user.FailedSignIns = 0;
                user.LockedUntil = Now.AddMinutes(_options.LockMinutes);
                logger.LogWarning("Account {UserId} locked after repeated wrong passwords", user.Id);
            }
            await db.SaveChangesAsync(ct);
            throw new AccountException(401, "invalid_credentials", WrongCredentials);
        }

        if (result == PasswordVerificationResult.SuccessRehashNeeded) user.PasswordHash = Hasher.HashPassword(user, password);
        user.FailedSignIns = 0;
        user.LockedUntil = null;
        user.LastSignInAt = Now;
        await db.SaveChangesAsync(ct);
        return user;
    }

    /// <summary>Changes the password. Every session opened before the change stops working.</summary>
    /// <summary>
    /// Deletes an account and everything kept for it, for good: profile, resumes and their versions and files,
    /// jobs with their analyses, tailoring and replies, lesson progress, job emails found, the day's counts and the
    /// links emailed to it. The person proves it is theirs with their password; wrong ones lock as at sign-in.
    /// It cannot be undone here. The database's own backups (kept for a week) still hold it until they age out.
    /// </summary>
    public async Task DeleteAccountAsync(Guid id, string? password, CancellationToken ct)
    {
        await CheckPasswordForDeletionAsync(id, password, ct);

        var scope = id.ToString("N");
        await using var tx = await db.Database.BeginTransactionAsync(ct);
        // Two kinds of row are not removed with the user by the database itself: export jobs, and the day's counts
        // of searches and code runs, which are kept under the account's id as text.
        await db.ExportJobs.Where(j => j.UserId == id).ExecuteDeleteAsync(ct);
        await RemoveProfileRecordsAsync(db.Profiles.Where(p => p.UserId == id).Select(p => p.Id), ct);
        await db.Set<Jobs.DataObjects.JobSearchUse>().Where(u => u.Scope == scope).ExecuteDeleteAsync(ct);
        await db.Set<Learning.DataObjects.CodeRunUse>().Where(u => u.Scope == scope).ExecuteDeleteAsync(ct);
        // The send audit has no foreign key (it is insert-only in normal operation); deleting the account is one of its exceptions. The send records go with the user row.
        await db.Set<Inbox.DataObjects.ReplySendAudit>().Where(a => a.UserId == id).ExecuteDeleteAsync(ct);
        // Everything else belongs to the user row and goes with it.
        await db.Users.Where(u => u.Id == id).ExecuteDeleteAsync(ct);
        await tx.CommitAsync(ct);
        logger.LogInformation("Account {UserId} was deleted at its owner's request", id);
    }

    /// <summary>The check that comes before deleting: the account is one that can be deleted here, and the password is its own.</summary>
    public async Task CheckPasswordForDeletionAsync(Guid id, string? password, CancellationToken ct)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == id, ct) ?? throw new UnauthorizedAccessException();
        if (user.Id == DatabaseInitializer.LocalUserId || user.PasswordHash is null)
            throw new AccountException(409, "no_password", "This account does not sign in with a password, so it cannot be deleted here.");
        if (user.LockedUntil is { } until && until > Now)
            throw new AccountException(429, "account_locked", LockedText(until, Now));
        if (Hasher.VerifyHashedPassword(user, user.PasswordHash, password ?? "") == PasswordVerificationResult.Failed)
        {
            user.FailedSignIns++;
            if (user.FailedSignIns >= _options.MaxFailedSignIns)
            {
                user.FailedSignIns = 0;
                user.LockedUntil = Now.AddMinutes(_options.LockMinutes);
            }
            await db.SaveChangesAsync(ct);
            throw new ValidationFailedException(new Dictionary<string, string[]> { ["password"] = ["That is not your password."] });
        }
        if (user.FailedSignIns != 0)
        {
            user.FailedSignIns = 0;
            await db.SaveChangesAsync(ct);
        }
    }

    public async Task<User> ChangePasswordAsync(Guid id, string? current, string? next, CancellationToken ct)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == id, ct) ?? throw new UnauthorizedAccessException();
        if (user.PasswordHash is null)
            throw new AccountException(409, "no_password", "This account does not sign in with a password.");
        if (user.LockedUntil is { } until && until > Now)
            throw new AccountException(429, "account_locked", LockedText(until, Now));

        if (Hasher.VerifyHashedPassword(user, user.PasswordHash, current ?? "") == PasswordVerificationResult.Failed)
        {
            user.FailedSignIns++;
            if (user.FailedSignIns >= _options.MaxFailedSignIns)
            {
                user.FailedSignIns = 0;
                user.LockedUntil = Now.AddMinutes(_options.LockMinutes);
            }
            await db.SaveChangesAsync(ct);
            throw new ValidationFailedException(new Dictionary<string, string[]> { ["currentPassword"] = ["That is not your current password."] });
        }
        if (AccountRules.PasswordProblem(next, user.Email) is { } problem)
            throw new ValidationFailedException(new Dictionary<string, string[]> { ["newPassword"] = [problem] });
        if (next == current)
            throw new ValidationFailedException(new Dictionary<string, string[]> { ["newPassword"] = ["Choose a password different from the current one."] });

        user.PasswordHash = Hasher.HashPassword(user, next!);
        user.SecurityStamp = NewStamp();
        user.FailedSignIns = 0;
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Account {UserId} changed its password", user.Id);
        return user;
    }

    /// <summary>Whether an account is started with a name and an email address, and finished from an emailed link.</summary>
    public bool SignupByEmail => _options.Mode == "Accounts" && email.IsConfigured;

    /// <summary>The most resume files kept at one time for accounts that were started and not yet finished (5 MB each at most).</summary>
    public const int MaxPendingResumes = 200;

    private static bool IsPending(User u) => u.PasswordHash is null && u.AuthProviderId.StartsWith("pending:", StringComparison.Ordinal);

    /// <summary>
    /// Starts an account: keeps what the person entered and emails them a link. Nothing can be signed in to
    /// until the link is opened and a password chosen. Asking again for the same address sends the link again
    /// and keeps what was entered the first time. It answers the same for an address that already has an account.
    /// </summary>
    public async Task SignUpAsync(string? firstName, string? lastName, string? location, string? address, byte[]? resume, string? resumeName, CancellationToken ct)
    {
        if (!_options.RegistrationOpen) throw new AccountException(403, "registration_closed", "New accounts are closed here. If you already have an account, sign in.");
        if (!SignupByEmail) throw new AccountException(503, "email_unavailable", "Email cannot be sent from this copy of Career Studio, so this cannot finish. Ask whoever runs it to set up email.");

        var (first, last, place, normalized) = ((firstName ?? "").Trim(), (lastName ?? "").Trim(), (location ?? "").Trim(), AccountRules.NormalizeEmail(address));
        var errors = new Dictionary<string, string[]>();
        if (AccountRules.NameProblem(first, "first name") is { } p1) errors["firstName"] = [p1];
        if (AccountRules.NameProblem(last, "last name") is { } p2) errors["lastName"] = [p2];
        if (AccountRules.LocationProblem(place) is { } p3) errors["location"] = [p3];
        if (AccountRules.EmailProblem(normalized) is { } p4) errors["email"] = [p4];
        if (resume is not null)
        {
            if (resume.Length > Profiles.BusinessObjects.ResumeTextReader.MaxBytes) errors["resume"] = ["That file is too large. The limit is 5 MB."];
            else if (resume.Length == 0 || Profiles.BusinessObjects.ResumeTextReader.Detect(resume) is null) errors["resume"] = ["Upload a Word document (.docx) or a PDF."];
        }
        if (errors.Count > 0) throw new ValidationFailedException(errors);

        await RemoveOldGuestsAsync(ct);
        // Accounts that were started and never finished do not stay around, nor does what was entered for them.
        var stale = Now.AddDays(-AccountEmails.VerifyDays - 1);
        await db.Users.Where(u => u.PasswordHash == null && u.AuthProviderId.StartsWith("pending:") && u.CreatedAt < stale && u.Id != DatabaseInitializer.LocalUserId)
            .ExecuteDeleteAsync(ct);

        var user = await db.Users.FirstOrDefaultAsync(u => u.Email == normalized, ct);
        // The answer is the same whether or not the address already has an account: anything else would let a
        // stranger find out who uses this application. The person who owns the address is told by email instead.
        if (user is not null && !IsPending(user))
        {
            await NoticeExistingAccountAsync(user, ct);
            return;
        }
        // An account already started for this address keeps what was first entered for it: only its link is sent
        // again. Otherwise anyone who knew the address could put their own name and resume in its place before
        // the person opened the link.
        if (user is not null)
        {
            var kept = await db.Set<Signup>().AsNoTracking().Where(s => s.UserId == user.Id).Select(s => s.FirstName).FirstOrDefaultAsync(ct);
            await SendLinkAsync(user, AccountToken.Signup, ct, kept ?? first);
            return;
        }
        if (user is null && _options.FirstAccountTakesLocalData)
            user = await db.Users.FirstOrDefaultAsync(u => u.Id == DatabaseInitializer.LocalUserId && u.PasswordHash == null, ct);
        if (user is null)
        {
            user = new User { Id = Guid.CreateVersion7(), CreatedAt = Now };
            db.Users.Add(user);
        }
        user.Email = normalized;
        user.AuthProviderId = $"pending:{user.Id:N}";
        if (user.Id != DatabaseInitializer.LocalUserId) user.CreatedAt = Now;

        var signup = await db.Set<Signup>().FirstOrDefaultAsync(s => s.UserId == user.Id, ct);
        if (signup is null) db.Set<Signup>().Add(signup = new Signup { UserId = user.Id });
        (signup.FirstName, signup.LastName, signup.Location, signup.CreatedAt) = (first, last, place.Length > 0 ? place : null, Now);
        // Anyone can start an account for any address, so the files kept for accounts not yet finished have a
        // ceiling together. Past it the account is still started; its resume is simply not kept, and can be
        // uploaded from the profile once the account exists.
        if (resume is not null && await db.Set<Signup>().CountAsync(s => s.ResumeFile != null && s.UserId != user.Id, ct) >= MaxPendingResumes)
        {
            logger.LogWarning("Sign-up resumes waiting have reached their ceiling; a resume was not kept.");
            resume = null;
        }
        signup.ResumeFile = resume;
        signup.ResumeFileName = resume is null ? null : SafeFileName(resumeName);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // The same address started twice at the same moment: the other one is the account, and it has its link.
            return;
        }

        // The answer is the same for every address, so a full queue is not told apart either: the link can be asked for again.
        if (await SendLinkAsync(user, AccountToken.Signup, ct, first) == Sent.No) logger.LogWarning("A sign-up link was not queued; it can be asked for again.");
        logger.LogInformation("Account {UserId} started; waiting for its emailed link", user.Id);
    }

    /// <summary>Sends the link again for an account that was started. Says nothing about whether there is one.</summary>
    public async Task ResendSignupAsync(string? address, CancellationToken ct)
    {
        var normalized = AccountRules.NormalizeEmail(address);
        // All of it, the look-up too, is done in the background and for every address, so the time of the answer says nothing.
        queue.TryEnqueueWork((sp, token) => sp.GetRequiredService<AccountManager>().ResendSignupNowAsync(normalized, token));
        await Task.CompletedTask;
    }

    internal async Task ResendSignupNowAsync(string normalized, CancellationToken ct)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Email == normalized, ct);
        if (user is null || !IsPending(user)) return;
        var first = await db.Set<Signup>().Where(s => s.UserId == user.Id).Select(s => s.FirstName).FirstOrDefaultAsync(ct);
        await SendLinkAsync(user, AccountToken.Signup, ct, first ?? "");
    }

    /// <summary>Who an emailed sign-up link is for, so the page can greet them before they choose a password.</summary>
    public async Task<(string FirstName, string Email)> SignupForAsync(string? token, CancellationToken ct)
    {
        var (_, user) = await RedeemAsync(token, AccountToken.Signup, ct);
        var first = await db.Set<Signup>().Where(s => s.UserId == user.Id).Select(s => s.FirstName).FirstOrDefaultAsync(ct);
        return (first ?? "", user.Email);
    }

    /// <summary>
    /// Finishes an account from its emailed link: the password is set, the address counts as confirmed, and
    /// the name and location go into the person's profile.
    /// </summary>
    public async Task<User> CompleteSignupAsync(string? token, string? password, CancellationToken ct)
    {
        var (row, user) = await RedeemAsync(token, AccountToken.Signup, ct);
        if (!IsPending(user)) throw new BadRequestException("invalid_token", BadLink);
        if (AccountRules.PasswordProblem(password, user.Email) is { } problem)
            throw new ValidationFailedException(new Dictionary<string, string[]> { ["password"] = [problem] });

        row.UsedAt = Now;
        user.AuthProviderId = $"password:{user.Id:N}";
        user.PasswordHash = Hasher.HashPassword(user, password!);
        user.SecurityStamp = NewStamp();
        user.EmailVerifiedAt = Now;
        user.LastSignInAt = Now;

        var signup = await db.Set<Signup>().FirstOrDefaultAsync(s => s.UserId == user.Id, ct);
        if (signup is not null)
        {
            var profile = await db.Profiles.FirstOrDefaultAsync(p => p.UserId == user.Id, ct);
            if (profile is null) db.Profiles.Add(profile = new Profiles.DataObjects.Profile { Id = Guid.CreateVersion7(), UserId = user.Id, CreatedAt = Now });
            profile.FullName ??= $"{signup.FirstName} {signup.LastName}";
            profile.LocationPreference ??= signup.Location;
            profile.UpdatedAt = Now;
        }
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Account {UserId} finished from its emailed link", user.Id);
        return user;
    }

    /// <summary>The resume uploaded when the account was started, until it has been read into the profile or declined.</summary>
    public async Task<(byte[] Content, string FileName)?> SignupResumeAsync(Guid id, CancellationToken ct)
    {
        var kept = await db.Set<Signup>().AsNoTracking().Where(s => s.UserId == id && s.ResumeFile != null)
            .Select(s => new { s.ResumeFile, s.ResumeFileName }).FirstOrDefaultAsync(ct);
        return kept is null ? null : (kept.ResumeFile!, kept.ResumeFileName ?? "resume");
    }

    public Task<string?> SignupResumeNameAsync(Guid id, CancellationToken ct) =>
        db.Set<Signup>().AsNoTracking().Where(s => s.UserId == id && s.ResumeFile != null).Select(s => s.ResumeFileName).FirstOrDefaultAsync(ct);

    public Task DiscardSignupResumeAsync(Guid id, CancellationToken ct) =>
        db.Set<Signup>().Where(s => s.UserId == id).ExecuteUpdateAsync(s => s.SetProperty(x => x.ResumeFile, (byte[]?)null).SetProperty(x => x.ResumeFileName, (string?)null), ct);

    /// <summary>The file's own name without any folder, kept only to show it back; never used as a path.</summary>
    private static string SafeFileName(string? name)
    {
        var bare = new string((name ?? "").Split('/', '\\').Last().Where(c => !char.IsControl(c) && c is not ('<' or '>' or '"')).ToArray()).Trim();
        return bare.Length == 0 ? "resume" : bare.Length > 200 ? bare[^200..] : bare;
    }

    /// <summary>Sends the confirmation link again. Returns false when one was sent in the last minute or email is off.</summary>
    public async Task<bool> ResendVerificationAsync(Guid id, CancellationToken ct)
    {
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == id, ct) ?? throw new UnauthorizedAccessException();
        if (IsGuest(user)) throw new AccountException(403, AccountRequired, "Create an account first.");
        if (user.EmailVerifiedAt is not null) return true;
        if (!email.IsConfigured) throw new AccountException(503, "email_unavailable", "Email cannot be sent from this copy of Career Studio, so this cannot finish. Ask whoever runs it to set up email.");
        return await SendLinkAsync(user, AccountToken.Verify, ct) switch
        {
            Sent.Yes => true,
            Sent.TooSoon => throw new AccountException(429, "email_recently_sent", "An email was sent a moment ago. Check your inbox and spam folder, or try again in a minute."),
            _ => throw new AccountException(503, "email_unavailable", "The email could not be sent just now. Try again in a moment."),
        };
    }

    public async Task VerifyEmailAsync(string? token, CancellationToken ct)
    {
        var (row, user) = await RedeemAsync(token, AccountToken.Verify, ct);
        row.UsedAt = Now;
        user.EmailVerifiedAt ??= Now;
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Account {UserId} confirmed its email address", user.Id);
    }

    /// <summary>
    /// Sends a link to set a new password, if the address has an account. It says nothing either way, so this
    /// cannot be used to find out who has an account.
    /// </summary>
    public async Task ForgotPasswordAsync(string? address, CancellationToken ct)
    {
        var normalized = AccountRules.NormalizeEmail(address);
        if (AccountRules.EmailProblem(normalized) is { } problem)
            throw new ValidationFailedException(new Dictionary<string, string[]> { ["email"] = [problem] });
        var user = await db.Users.FirstOrDefaultAsync(u => u.Email == normalized && u.PasswordHash != null, ct);
        if (user is not null) await SendLinkAsync(user, AccountToken.Reset, ct);
        else await SameWorkAsync(ct);
    }

    /// <summary>
    /// For an address with no account: the work an account's request does besides the email (a token made and hashed, a
    /// look at the earlier ones), so the two take about the same time. The email itself is only queued, on both paths.
    /// </summary>
    private async Task SameWorkAsync(CancellationToken ct)
    {
        _ = Hash(Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)));
        _ = await db.Set<AccountToken>().Where(t => t.UserId == Guid.Empty && t.Purpose == AccountToken.Reset && t.UsedAt == null).ToListAsync(ct);
        _ = await db.Set<AccountToken>().AnyAsync(t => t.UserId == Guid.Empty && t.Purpose == "notice", ct);
    }

    /// <summary>Sets a new password from an emailed link. Every session ends, and the address counts as confirmed.</summary>
    public async Task ResetPasswordAsync(string? token, string? password, CancellationToken ct)
    {
        var (row, user) = await RedeemAsync(token, AccountToken.Reset, ct);
        if (AccountRules.PasswordProblem(password, user.Email) is { } problem)
            throw new ValidationFailedException(new Dictionary<string, string[]> { ["password"] = [problem] });

        row.UsedAt = Now;
        user.PasswordHash = Hasher.HashPassword(user, password!);
        user.SecurityStamp = NewStamp();
        user.FailedSignIns = 0;
        user.LockedUntil = null;
        user.EmailVerifiedAt ??= Now; // the link reached them, so the address is theirs
        await db.SaveChangesAsync(ct);
        logger.LogInformation("Account {UserId} set a new password from an emailed link", user.Id);
    }

    private async Task<(AccountToken Row, User User)> RedeemAsync(string? token, string purpose, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(token) || token.Length > 200) throw new BadRequestException("invalid_token", BadLink);
        var hash = Hash(token.Trim());
        var row = await db.Set<AccountToken>().FirstOrDefaultAsync(t => t.TokenHash == hash && t.Purpose == purpose, ct);
        if (row is null || row.UsedAt is not null || row.ExpiresAt <= Now) throw new BadRequestException("invalid_token", BadLink);
        var user = await db.Users.FirstOrDefaultAsync(u => u.Id == row.UserId, ct) ?? throw new BadRequestException("invalid_token", BadLink);
        return (row, user);
    }

    /// <summary>Makes a one-time link and emails it. Earlier unused links of the same kind stop working.</summary>
    private async Task<Sent> SendLinkAsync(User user, string purpose, CancellationToken ct, string firstName = "")
    {
        if (!email.IsConfigured) return Sent.No;
        var earlier = await db.Set<AccountToken>().Where(t => t.UserId == user.Id && t.Purpose == purpose && t.UsedAt == null).ToListAsync(ct);
        if (earlier.Any(t => t.CreatedAt > Now - BetweenEmails)) return Sent.TooSoon;
        db.Set<AccountToken>().RemoveRange(earlier);

        var token = Convert.ToBase64String(RandomNumberGenerator.GetBytes(32)).TrimEnd('=').Replace('+', '-').Replace('/', '_');
        var life = purpose == AccountToken.Reset ? TimeSpan.FromMinutes(AccountEmails.ResetMinutes) : TimeSpan.FromDays(AccountEmails.VerifyDays);
        db.Set<AccountToken>().Add(new AccountToken
        {
            Id = Guid.CreateVersion7(), UserId = user.Id, Purpose = purpose, TokenHash = Hash(token), CreatedAt = Now, ExpiresAt = Now + life,
        });
        await db.SaveChangesAsync(ct);

        var publicUrl = emailOptions.Value.PublicUrl;
        var message = purpose == AccountToken.Reset ? AccountEmails.Reset(user.Email, publicUrl, token)
            : purpose == AccountToken.Signup ? AccountEmails.Signup(user.Email, firstName, publicUrl, token)
            : AccountEmails.Verify(user.Email, publicUrl, token);
        return queue.TryEnqueue(message) ? Sent.Yes : Sent.No;
    }

    private const string Notice = "notice";

    /// <summary>
    /// Tells the owner of an address, by email and at most once an hour, that someone tried to create an account
    /// with it though it has one. To the person who tried, nothing is different.
    /// </summary>
    private async Task NoticeExistingAccountAsync(User user, CancellationToken ct)
    {
        if (!email.IsConfigured) return;
        var recent = Now.AddHours(-1);
        if (await db.Set<AccountToken>().AnyAsync(t => t.UserId == user.Id && t.Purpose == Notice && t.CreatedAt > recent, ct)) return;
        await db.Set<AccountToken>().Where(t => t.UserId == user.Id && t.Purpose == Notice).ExecuteDeleteAsync(ct);
        // Only a note of when the last one went: its "token" is random and opens nothing.
        db.Set<AccountToken>().Add(new AccountToken
        {
            Id = Guid.CreateVersion7(), UserId = user.Id, Purpose = Notice, CreatedAt = Now, ExpiresAt = Now.AddHours(1), UsedAt = Now,
            TokenHash = Hash(Convert.ToBase64String(RandomNumberGenerator.GetBytes(32))),
        });
        await db.SaveChangesAsync(ct);
        queue.TryEnqueue(AccountEmails.AlreadyHaveAccount(user.Email, emailOptions.Value.PublicUrl));
    }

    private enum Sent { Yes, No, TooSoon }

    private static string Hash(string token) => Convert.ToHexString(SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(token)));

    private static AccountException Taken() =>
        new(409, "email_taken", "An account with this email address already exists. Sign in instead.");

    private static string NewStamp() => Convert.ToHexString(RandomNumberGenerator.GetBytes(16));
}
