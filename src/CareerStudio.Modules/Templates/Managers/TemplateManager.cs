using CareerStudio.Modules.Shared.Persistence;
using CareerStudio.Modules.Templates.DataObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.Modules.Templates.Managers;

public sealed class TemplateManager(ICareerStudioDb db)
{
    public async Task<IReadOnlyList<TemplateDto>> ListActiveAsync(CancellationToken ct)
    {
        var rows = await db.Templates.AsNoTracking()
            .Where(t => t.IsActive)
            .OrderBy(t => t.Name).ThenByDescending(t => t.Version)
            .ToListAsync(ct);

        return rows.Select(t => new TemplateDto(t.Key, t.Version, t.Name, ContentJson.DeserializeDesign(t.DefaultsJson))).ToList();
    }

    /// <summary>Latest active version of a template, or null.</summary>
    public async Task<TemplateDto?> FindLatestAsync(string key, CancellationToken ct)
    {
        var row = await db.Templates.AsNoTracking()
            .Where(t => t.IsActive && t.Key == key)
            .OrderByDescending(t => t.Version)
            .FirstOrDefaultAsync(ct);

        return row is null ? null : new TemplateDto(row.Key, row.Version, row.Name, ContentJson.DeserializeDesign(row.DefaultsJson));
    }

    public Task<bool> ExistsAsync(string key, int version, CancellationToken ct) =>
        db.Templates.AsNoTracking().AnyAsync(t => t.IsActive && t.Key == key && t.Version == version, ct);
}
