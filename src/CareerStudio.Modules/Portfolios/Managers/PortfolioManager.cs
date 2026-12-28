using System.Text.Json;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Portfolios.BusinessObjects;
using CareerStudio.Modules.Portfolios.DataObjects;
using CareerStudio.Modules.Resumes.Managers;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace CareerStudio.Modules.Portfolios.Managers;

/// <summary>
/// The signed-in person's portfolio (ADR 0042), and the one thing anyone may read without signing in: a
/// portfolio that its owner has published, by its address name. Accounts only: a free try has none.
/// </summary>
public sealed class PortfolioManager(
    CareerStudioDbContext db, ICurrentUser currentUser, ResumeManager resumes, AccountManager accounts, TimeProvider clock, ILogger<PortfolioManager> logger)
{
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);
    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    private void RequireAccount()
    {
        if (currentUser.IsGuest) throw new AccountException(403, "account_required", "Create an account to make a portfolio: it is free.");
    }

    /// <summary>The person's portfolio; or, when they have none yet, one suggested from their resume and profile, with nothing saved.</summary>
    public async Task<PortfolioDto> GetAsync(CancellationToken ct)
    {
        RequireAccount();
        var row = await db.Set<Portfolio>().AsNoTracking().FirstOrDefaultAsync(p => p.UserId == currentUser.UserId, ct);
        if (row is not null) return ToDto(row, Read(row.ContentJson));

        var content = await FromResumeAsync(ct);
        return new PortfolioDto(false, true, await FreeSlugAsync(PortfolioRules.SlugFrom(content.Name), ct), PortfolioRules.DefaultDesign, false, false, content, null, null, null, PortfolioRules.Designs);
    }

    /// <summary>What the resume and profile would make of a portfolio now. Saves nothing: the person takes from it what they want.</summary>
    public async Task<PortfolioContent> FromResumeAsync(CancellationToken ct)
    {
        RequireAccount();
        var profile = await db.Profiles.AsNoTracking().Include(p => p.Skills).FirstOrDefaultAsync(p => p.UserId == currentUser.UserId, ct);
        Resumes.BusinessObjects.ResumeContent? resume = null;
        if (profile?.BaseResumeId is { } baseId)
        {
            try { resume = (await resumes.GetAsync(baseId, ct)).Value.Content; }
            catch (NotFoundException) { }
        }
        var skills = (profile?.Skills ?? []).OrderByDescending(s => s.IsTopStrength).ThenBy(s => s.Position).Select(s => s.Name).ToList();
        var content = PortfolioRules.FromResume(resume, profile?.TargetRole is { Length: > 0 } role ? role : profile?.CurrentTitle, skills);
        return content.Name.Length > 0 ? content : content with { Name = profile?.FullName ?? "" };
    }

    public async Task<PortfolioDto> SaveAsync(SavePortfolioRequest? request, CancellationToken ct)
    {
        RequireAccount();
        var slug = (request?.Slug ?? "").Trim().ToLowerInvariant();
        var design = (request?.Design ?? "").Trim().ToLowerInvariant();
        var (content, errors) = PortfolioRules.Clean(request?.Content);
        if (PortfolioRules.SlugProblem(slug) is { } slugProblem) errors["slug"] = [slugProblem];
        else if (await db.Set<Portfolio>().AnyAsync(p => p.Slug == slug && p.UserId != currentUser.UserId, ct)) errors["slug"] = ["That address is taken. Choose another."];
        if (!PortfolioRules.Designs.Contains(design)) errors["design"] = ["Choose a design from the list."];
        if (errors.Count > 0) throw new ValidationFailedException(errors);

        var row = await db.Set<Portfolio>().FirstOrDefaultAsync(p => p.UserId == currentUser.UserId, ct);
        if (row is null) db.Set<Portfolio>().Add(row = new Portfolio { UserId = currentUser.UserId, CreatedAt = Now });
        (row.Slug, row.Design, row.ContentJson, row.UpdatedAt) = (slug, design, JsonSerializer.Serialize(content, Json), Now);
        if (request?.Searchable is { } searchable) row.Searchable = searchable;
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // Two people took the same address at the same moment: the unique index let one through.
            throw new ValidationFailedException(new Dictionary<string, string[]> { ["slug"] = ["That address is taken. Choose another."] });
        }
        return ToDto(row, content);
    }

    /// <summary>
    /// Makes the page readable by anyone with its address, or takes it down again. Publishing needs a confirmed
    /// email address: a public page under an address nobody has proved is theirs would be an easy way to pose
    /// as someone.
    /// </summary>
    public async Task<PortfolioDto> PublishAsync(bool published, CancellationToken ct)
    {
        RequireAccount();
        var row = await db.Set<Portfolio>().FirstOrDefaultAsync(p => p.UserId == currentUser.UserId, ct)
            ?? throw new StateConflictException("portfolio_missing", "Save your portfolio first.");
        if (published && await accounts.NeedsVerificationAsync(currentUser.UserId, ct))
            throw new AccountException(403, "email_unconfirmed", "Confirm your email address before publishing: open the link we emailed you.");
        if (row.Published != published)
        {
            (row.Published, row.PublishedAt, row.UpdatedAt) = (published, published ? Now : row.PublishedAt, Now);
            await db.SaveChangesAsync(ct);
            logger.LogInformation("Portfolio of {UserId} was {Change}", currentUser.UserId, published ? "published" : "taken down");
        }
        return ToDto(row, Read(row.ContentJson));
    }

    /// <summary>Removes the portfolio for good: the page stops existing and its address is free again.</summary>
    public async Task DeleteAsync(CancellationToken ct)
    {
        RequireAccount();
        await db.Set<Portfolio>().Where(p => p.UserId == currentUser.UserId).ExecuteDeleteAsync(ct);
    }

    /// <summary>A published portfolio, for anyone. One that is not published does not exist as far as this is concerned.</summary>
    public async Task<PublicPortfolioDto> PublicAsync(string? slug, CancellationToken ct)
    {
        var name = (slug ?? "").Trim().ToLowerInvariant();
        if (PortfolioRules.SlugProblem(name) is not null) throw new NotFoundException("That portfolio");
        var row = await db.Set<Portfolio>().AsNoTracking().FirstOrDefaultAsync(p => p.Slug == name && p.Published, ct) ?? throw new NotFoundException("That portfolio");
        return new PublicPortfolioDto(row.Slug, row.Design, row.Searchable, PortfolioRules.ForPublic(Read(row.ContentJson)), DateTime.SpecifyKind(row.UpdatedAt, DateTimeKind.Utc));
    }

    /// <summary>The name asked for if nobody has it, or the same with a number after it. Empty when there was no name to start from.</summary>
    private async Task<string> FreeSlugAsync(string wanted, CancellationToken ct)
    {
        if (wanted.Length == 0) return "";
        var taken = await db.Set<Portfolio>().AsNoTracking().Where(p => p.Slug.StartsWith(wanted)).Select(p => p.Slug).ToListAsync(ct);
        if (!taken.Contains(wanted)) return wanted;
        for (var n = 2; n < 100; n++)
        {
            var suffix = $"-{n}";
            var candidate = (wanted.Length + suffix.Length > PortfolioRules.MaxSlug ? wanted[..(PortfolioRules.MaxSlug - suffix.Length)].TrimEnd('-') : wanted) + suffix;
            if (!taken.Contains(candidate)) return candidate;
        }
        return "";
    }

    private static PortfolioContent Read(string json)
    {
        try { return JsonSerializer.Deserialize<PortfolioContent>(json, Json) ?? new PortfolioContent(); }
        catch (JsonException) { return new PortfolioContent(); }
    }

    private static PortfolioDto ToDto(Portfolio row, PortfolioContent content) =>
        new(true, false, row.Slug, row.Design, row.Published, row.Searchable, content, $"/p/{row.Slug}",
            DateTime.SpecifyKind(row.UpdatedAt, DateTimeKind.Utc), row.PublishedAt is { } at ? DateTime.SpecifyKind(at, DateTimeKind.Utc) : null, PortfolioRules.Designs);
}
