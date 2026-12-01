using CareerStudio.Modules.Templates.BusinessObjects;
using CareerStudio.Modules.Templates.DataObjects;
using CareerStudio.Modules.Identity.DataObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;

namespace CareerStudio.Modules.Shared.Persistence;

/// <summary>Applies migrations and seeds reference data (templates, the local user).</summary>
public sealed class DatabaseInitializer(CareerStudioDbContext db, TimeProvider clock, ILogger<DatabaseInitializer> logger)
{
    /// <summary>Fixed identity of the local single user (ADR 0003).</summary>
    public static readonly Guid LocalUserId = Guid.Parse("00000000-0000-7000-8000-000000000001");
    public const string LocalUserProviderId = "local:default";

    public async Task InitializeAsync(bool migrate, bool seedLocalUser, CancellationToken ct = default)
    {
        if (migrate)
        {
            await db.Database.MigrateAsync(ct);
            logger.LogInformation("Database migrations applied");
        }

        await SeedTemplatesAsync(ct);
        if (seedLocalUser) await EnsureUserAsync(LocalUserId, "local@careerstudio.invalid", LocalUserProviderId, ct);
    }

    public async Task EnsureUserAsync(Guid id, string email, string providerId, CancellationToken ct = default)
    {
        if (await db.Users.AnyAsync(u => u.Id == id, ct)) return;
        db.Users.Add(new User { Id = id, Email = email, AuthProviderId = providerId, CreatedAt = clock.GetUtcNow().UtcDateTime });
        await db.SaveChangesAsync(ct);
    }

    private async Task SeedTemplatesAsync(CancellationToken ct)
    {
        var existing = await db.Templates.ToListAsync(ct);
        foreach (var def in TemplateCatalog.BuiltIn)
        {
            var json = ContentJson.Serialize(def.Defaults);
            var row = existing.FirstOrDefault(t => t.Key == def.Key && t.Version == def.Version);
            if (row is null)
            {
                db.Templates.Add(new Template { Id = Guid.CreateVersion7(), Key = def.Key, Version = def.Version, Name = def.Name, DefaultsJson = json, IsActive = true });
            }
            else
            {
                row.Name = def.Name;
                row.DefaultsJson = json;
            }
        }
        await db.SaveChangesAsync(ct);
    }
}
