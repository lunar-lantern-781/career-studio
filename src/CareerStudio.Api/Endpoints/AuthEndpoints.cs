using System.Security.Claims;
using CareerStudio.Api.Auth;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Shared;
using Microsoft.AspNetCore.Authentication;

namespace CareerStudio.Api.Endpoints;

public sealed record CredentialsRequest(string? Email, string? Password);
public sealed record ChangePasswordRequest(string? CurrentPassword, string? NewPassword);

/// <param name="Mode">"accounts" when people sign in; "local" when the app runs for one person without a sign-in.</param>
/// <param name="ConfirmEmail">True when this account still has to open the link emailed to it; AI features wait for that.</param>
/// <param name="Owner">True for the owner's account, which may see app-wide figures.</param>
public sealed record SessionDto(string Mode, bool SignedIn, string? Email, bool RegistrationOpen, bool ConfirmEmail = false, bool Owner = false);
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
            return Results.Ok(new SessionDto("accounts", user is not null, user?.Email, svc.RegistrationOpen,
                user is { EmailVerifiedAt: null } && svc.VerificationRequired, user is not null && await svc.IsOwnerAsync(user.Id, ct)));
        }).AllowAnonymous();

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
            if (!svc.CanSendEmail) throw new AccountException(503, "email_unavailable", "Email cannot be sent from this copy of Career Studio, so a password cannot be reset here.");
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

        auth.MapPost("/sign-out", async (HttpContext http) =>
        {
            if (accounts) await http.SignOutAsync(Accounts.Scheme);
            return Results.NoContent();
        }).AllowAnonymous();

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
