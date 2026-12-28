using System.Security.Claims;
using CareerStudio.Api.Auth;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Shared;
using Microsoft.AspNetCore.Authentication;

namespace CareerStudio.Api.Endpoints;

public sealed record CredentialsRequest(string? Email, string? Password);
public sealed record ChangePasswordRequest(string? CurrentPassword, string? NewPassword);
public sealed record DeleteAccountRequest(string? Password);

/// <param name="Mode">"accounts" when people sign in; "local" when the app runs for one person without a sign-in.</param>
/// <param name="ConfirmEmail">True when this account still has to open the link emailed to it; AI features wait for that.</param>
/// <param name="Owner">True for the owner's account, which may see app-wide figures.</param>
/// <param name="SignupByEmail">True when an account is started with a name and an email address and finished from an emailed link.</param>
/// <param name="SignupResume">The name of the resume uploaded when the account was started, while it waits to be read into the profile.</param>
public sealed record SessionDto(string Mode, bool SignedIn, string? Email, bool RegistrationOpen, bool ConfirmEmail = false, bool Owner = false,
    bool SignupByEmail = false, string? SignupResume = null, bool Guest = false, bool GuestUsed = false, bool GuestsAllowed = false, int? GuestKeepHours = null, int? GuestJobs = null);
public sealed record EmailRequest(string? Email);
public sealed record SignupLinkDto(string FirstName, string Email);
public sealed record TokenRequest(string? Token);
public sealed record ForgotPasswordRequest(string? Email);
public sealed record ResetPasswordRequest(string? Token, string? Password);

public static class AuthEndpoints
{
    public const string RateLimitPolicy = "auth";

    public static RouteGroupBuilder MapAuthEndpoints(this RouteGroupBuilder api, bool accounts)
    {
        var auth = api.MapGroup("/auth");

        // Who is using the app. Never an error for a visitor who is not signed in: the web app asks this first.
        auth.MapGet("/session", async (HttpContext http, AccountManager svc, CancellationToken ct) =>
        {
            if (!accounts) return Results.Ok(new SessionDto("local", true, null, false, Owner: true));
            var user = Guid.TryParse(http.User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) ? await svc.FindAsync(id, ct) : null;
            // A visitor trying the app has a session but no account: no email address, nothing to confirm.
            if (user is not null && AccountManager.IsGuest(user))
                return Results.Ok(new SessionDto("accounts", true, null, svc.RegistrationOpen, SignupByEmail: svc.SignupByEmail,
                    Guest: true, GuestUsed: await svc.GuestUsedAsync(user.Id, ct), GuestsAllowed: true, GuestKeepHours: svc.GuestKeepHours, GuestJobs: svc.GuestJobs));
            return Results.Ok(new SessionDto("accounts", user is not null, user?.Email, svc.RegistrationOpen,
                user is { EmailVerifiedAt: null } && svc.VerificationRequired, user is not null && await svc.IsOwnerAsync(user.Id, ct),
                svc.SignupByEmail, user is null ? null : await svc.SignupResumeNameAsync(user.Id, ct), GuestsAllowed: svc.GuestsAllowed, GuestJobs: svc.GuestsAllowed ? svc.GuestJobs : null));
        }).AllowAnonymous();

        // Trying the app without an account: a temporary session that may make a couple of tailored resumes (ADR 0028, ADR 0044).
        auth.MapPost("/guest", async (HttpContext http, AccountManager svc, CancellationToken ct) =>
        {
            RequireAccounts(accounts);
            // Already trying it, or signed in: carry on with that.
            if (Guid.TryParse(http.User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) && await svc.FindAsync(id, ct) is not null)
                return Results.NoContent();
            var guest = await svc.StartGuestAsync(http.Connection.RemoteIpAddress?.ToString() ?? "unknown", ct);
            await http.StartSessionAsync(guest);
            return Results.NoContent();
        }).AllowAnonymous().RequireRateLimiting(RateLimitPolicy);

        // Starting an account: a name, an email address, optionally a location and a resume. Nothing can be
        // signed in to until the emailed link is opened and a password chosen there.
        auth.MapPost("/sign-up", async (HttpRequest request, AccountManager svc, CancellationToken ct) =>
            {
                RequireAccounts(accounts);
                if (!request.HasFormContentType) throw new BadRequestException("malformed_request", "Send the details as a form.");
                var form = await request.ReadFormAsync(ct);
                byte[]? resume = null;
                string? resumeName = null;
                if (form.Files.GetFile("resume") is { } file)
                {
                    if (file.Length > ResumeTextReader.MaxBytes) throw new FileTooLargeException(ResumeTextReader.MaxBytes);
                    using var buffer = new MemoryStream((int)file.Length);
                    await file.CopyToAsync(buffer, ct);
                    (resume, resumeName) = (buffer.ToArray(), file.FileName);
                }
                await svc.SignUpAsync(form["firstName"], form["lastName"], form["location"], form["email"], resume, resumeName, ct);
                return Results.NoContent();
            })
            .AllowAnonymous().DisableAntiforgery()
            .WithMetadata(new Microsoft.AspNetCore.Mvc.RequestSizeLimitAttribute(ResumeTextReader.MaxBytes + 64 * 1024))
            .RequireRateLimiting(RateLimitPolicy);

        auth.MapPost("/sign-up/resend", async (EmailRequest body, AccountManager svc, CancellationToken ct) =>
        {
            RequireAccounts(accounts);
            await svc.ResendSignupAsync(body.Email, ct);
            return Results.NoContent();
        }).AllowAnonymous().RequireRateLimiting(RateLimitPolicy);

        auth.MapPost("/sign-up/check", async (TokenRequest body, AccountManager svc, CancellationToken ct) =>
        {
            RequireAccounts(accounts);
            var (firstName, email) = await svc.SignupForAsync(body.Token, ct);
            return Results.Ok(new SignupLinkDto(firstName, email));
        }).AllowAnonymous().RequireRateLimiting(RateLimitPolicy);

        auth.MapPost("/sign-up/complete", async (ResetPasswordRequest body, HttpContext http, AccountManager svc, CancellationToken ct) =>
        {
            RequireAccounts(accounts);
            var user = await svc.CompleteSignupAsync(body.Token, body.Password, ct);
            await http.StartSessionAsync(user);
            return Results.Ok(new SessionDto("accounts", true, user.Email, svc.RegistrationOpen, SignupByEmail: svc.SignupByEmail,
                SignupResume: await svc.SignupResumeNameAsync(user.Id, ct)));
        }).AllowAnonymous().RequireRateLimiting(RateLimitPolicy);

        // The resume uploaded when the account was started, for the profile page to read; then it is let go.
        auth.MapGet("/sign-up/resume", async (AccountManager svc, ICurrentUser me, CancellationToken ct) =>
            await svc.SignupResumeAsync(me.UserId, ct) is var (content, name)
                ? Results.File(content, "application/octet-stream", name)
                : throw new NotFoundException());

        auth.MapDelete("/sign-up/resume", async (AccountManager svc, ICurrentUser me, CancellationToken ct) =>
        {
            await svc.DiscardSignupResumeAsync(me.UserId, ct);
            return Results.NoContent();
        });

        // The link in the confirmation email. Works signed in or not: it may be opened on another device.
        auth.MapPost("/verify-email", async (TokenRequest body, AccountManager svc, CancellationToken ct) =>
        {
            RequireAccounts(accounts);
            await svc.VerifyEmailAsync(body.Token, ct);
            return Results.NoContent();
        }).AllowAnonymous().RequireRateLimiting(RateLimitPolicy);

        auth.MapPost("/verify-email/resend", async (AccountManager svc, ICurrentUser me, CancellationToken ct) =>
        {
            RequireAccounts(accounts);
            await svc.ResendVerificationAsync(me.UserId, ct);
            return Results.NoContent();
        }).RequireRateLimiting(RateLimitPolicy);

        // Always the same answer, whether or not the address has an account.
        auth.MapPost("/forgot-password", async (ForgotPasswordRequest body, AccountManager svc, CancellationToken ct) =>
        {
            RequireAccounts(accounts);
            if (!svc.CanSendEmail) throw new AccountException(503, "email_unavailable", "Email cannot be sent from this copy of Career Studio, so this cannot finish. Ask whoever runs it to set up email.");
            await svc.ForgotPasswordAsync(body.Email, ct);
            return Results.NoContent();
        }).AllowAnonymous().RequireRateLimiting(RateLimitPolicy);

        auth.MapPost("/reset-password", async (ResetPasswordRequest body, HttpContext http, AccountManager svc, CancellationToken ct) =>
        {
            RequireAccounts(accounts);
            await svc.ResetPasswordAsync(body.Token, body.Password, ct);
            await http.SignOutAsync(Accounts.Scheme);
            return Results.NoContent();
        }).AllowAnonymous().RequireRateLimiting(RateLimitPolicy);

        auth.MapPost("/register", async (CredentialsRequest body, HttpContext http, AccountManager svc, CancellationToken ct) =>
        {
            RequireAccounts(accounts);
            var user = await svc.RegisterAsync(body.Email, body.Password, ct);
            await http.StartSessionAsync(user);
            return Results.Ok(new SessionDto("accounts", true, user.Email, svc.RegistrationOpen, svc.VerificationRequired));
        }).AllowAnonymous().RequireRateLimiting(RateLimitPolicy);

        auth.MapPost("/sign-in", async (CredentialsRequest body, HttpContext http, AccountManager svc, CancellationToken ct) =>
        {
            RequireAccounts(accounts);
            var user = await svc.VerifyAsync(body.Email, body.Password, ct);
            await http.StartSessionAsync(user);
            return Results.Ok(new SessionDto("accounts", true, user.Email, svc.RegistrationOpen, user.EmailVerifiedAt is null && svc.VerificationRequired));
        }).AllowAnonymous().RequireRateLimiting(RateLimitPolicy);

        // Ends this session on the server as well as in this browser: a copy of its cookie stops working too.
        auth.MapPost("/sign-out", async (HttpContext http, AccountManager svc, CancellationToken ct) =>
        {
            if (accounts)
            {
                var signedIn = await http.AuthenticateAsync(Accounts.Scheme);
                if (signedIn.Succeeded && Guid.TryParse(signedIn.Principal.FindFirst(System.Security.Claims.ClaimTypes.NameIdentifier)?.Value, out var id)
                    && signedIn.Principal.FindFirst(Accounts.SessionClaim)?.Value is { Length: > 0 } session)
                    await svc.EndSessionAsync(id, session, ct);
                await http.SignOutAsync(Accounts.Scheme);
            }
            return Results.NoContent();
        }).AllowAnonymous();

        // Deletes the account and everything kept for it. A Gmail permission is given up at Google first, while there
        // is still an account to act for; if that fails the account is deleted all the same.
        auth.MapPost("/delete-account", async (DeleteAccountRequest body, HttpContext http, AccountManager svc, ICurrentUser me,
            CareerStudio.Modules.Inbox.Managers.MailManager mail, ILoggerFactory logs, CancellationToken ct) =>
        {
            RequireAccounts(accounts);
            if (me.IsGuest) throw new AccountException(409, "no_password", "A free try has no account to delete: its work is removed on its own.");
            await svc.CheckPasswordForDeletionAsync(me.UserId, body.Password, ct);
            try { await mail.DeleteAllAsync(ct); }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                logs.CreateLogger("CareerStudio.Account").LogWarning("Mail connections could not be given up before an account was deleted: {Reason}", e.GetType().Name);
            }
            await svc.DeleteAccountAsync(me.UserId, body.Password, ct);
            await http.SignOutAsync(Accounts.Scheme);
            return Results.NoContent();
        }).RequireRateLimiting(RateLimitPolicy);

        // The session that changes the password stays signed in; every other one ends.
        auth.MapPost("/password", async (ChangePasswordRequest body, HttpContext http, AccountManager svc, ICurrentUser me, CancellationToken ct) =>
        {
            RequireAccounts(accounts);
            var user = await svc.ChangePasswordAsync(me.UserId, body.CurrentPassword, body.NewPassword, ct);
            await http.StartSessionAsync(user);
            return Results.NoContent();
        }).RequireRateLimiting(RateLimitPolicy);

        return api;
    }

    private static void RequireAccounts(bool accounts)
    {
        if (!accounts) throw new AccountException(409, "accounts_off", "This copy of Career Studio runs without accounts.");
    }
}
