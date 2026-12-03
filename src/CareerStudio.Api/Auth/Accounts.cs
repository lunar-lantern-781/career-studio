using System.Security.Claims;
using CareerStudio.Api.Http;
using CareerStudio.Modules.Identity.DataObjects;
using CareerStudio.Modules.Identity.Managers;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;

namespace CareerStudio.Api.Auth;

/// <summary>
/// Sign-in with an account (ADR 0023). The session is a cookie the browser cannot read from script, sent only
/// to this site. It names the account and carries the account's security stamp, which is compared with the
/// database on every request: changing the password ends every other session at once.
/// </summary>
public static class Accounts
{
    public const string Scheme = CookieAuthenticationDefaults.AuthenticationScheme;
    public const string StampClaim = "cs:stamp";
    public const string CookieName = "cs_session";

    public static void AddAccountSessions(this IServiceCollection services, bool development)
    {
        services.AddAuthentication(Scheme).AddCookie(Scheme, o =>
        {
            o.Cookie.Name = CookieName;
            o.Cookie.HttpOnly = true;
            o.Cookie.SameSite = SameSiteMode.Lax;
            // Over plain http the cookie is only accepted on a developer's own computer.
            o.Cookie.SecurePolicy = development ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
            o.ExpireTimeSpan = TimeSpan.FromDays(14);
            o.SlidingExpiration = true;
            // This is an API: say "not signed in" instead of redirecting to a page.
            o.Events.OnRedirectToLogin = ctx => ProblemCodes.WriteAsync(ctx.HttpContext, 401, "unauthenticated", "Sign in to continue.");
            o.Events.OnRedirectToAccessDenied = ctx => ProblemCodes.WriteAsync(ctx.HttpContext, 403, "forbidden", "You cannot do that.");
            o.Events.OnValidatePrincipal = async ctx =>
            {
                var accounts = ctx.HttpContext.RequestServices.GetRequiredService<AccountManager>();
                var id = ctx.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
                var stamp = ctx.Principal?.FindFirstValue(StampClaim);
                if (!Guid.TryParse(id, out var userId) || !await accounts.IsCurrentAsync(userId, stamp, ctx.HttpContext.RequestAborted))
                {
                    ctx.RejectPrincipal();
                    await ctx.HttpContext.SignOutAsync(Scheme);
                }
            };
        });
    }

    public static Task StartSessionAsync(this HttpContext http, User user)
    {
        var identity = new ClaimsIdentity(
            [new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()), new Claim(StampClaim, user.SecurityStamp)], Scheme);
        if (AccountManager.IsGuest(user)) identity.AddClaim(new Claim(HttpCurrentUser.GuestClaim, "1"));
        return http.SignInAsync(Scheme, new ClaimsPrincipal(identity), new AuthenticationProperties { IsPersistent = true });
    }
}
