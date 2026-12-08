using System.Security.Claims;
using Microsoft.AspNetCore.Http;

namespace CareerStudio.Modules.Identity.Managers;

/// <summary>The authenticated caller. Every query is scoped to <see cref="UserId"/>.</summary>
public interface ICurrentUser
{
    Guid UserId { get; }

    /// <summary>A visitor trying the app without an account: one job, a small AI allowance, nothing kept for long.</summary>
    bool IsGuest => false;
}

/// <summary>Resolves the caller from the authenticated principal. Fails closed.</summary>
public sealed class HttpCurrentUser(IHttpContextAccessor accessor) : ICurrentUser
{
    public const string GuestClaim = "cs:guest";

    public bool IsGuest => accessor.HttpContext?.User.HasClaim(GuestClaim, "1") == true;

    public Guid UserId
    {
        get
        {
            var value = accessor.HttpContext?.User.FindFirstValue(ClaimTypes.NameIdentifier);
            return Guid.TryParse(value, out var id)
                ? id
                : throw new UnauthorizedAccessException("No authenticated user.");
        }
    }
}
