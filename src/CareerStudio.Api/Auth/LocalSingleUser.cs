using System.Security.Claims;
using System.Text.Encodings.Web;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;

namespace CareerStudio.Api.Auth;

public sealed class AuthOptions
{
    public const string ModeLocalSingleUser = "LocalSingleUser";
    public const string ModeAccounts = "Accounts";

    public string Mode { get; set; } = "";
    public bool AllowLocalSingleUserOutsideDevelopment { get; set; }
}

/// <summary>
/// Development-only scheme (ADR 0003): every request is the one seeded local user.
/// There is no credential, so this must never be reachable from a network.
/// </summary>
public sealed class LocalSingleUserHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SchemeName = "LocalSingleUser";

    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var identity = new ClaimsIdentity(
            [new Claim(ClaimTypes.NameIdentifier, DatabaseInitializer.LocalUserId.ToString())], SchemeName);
        return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), SchemeName)));
    }
}
