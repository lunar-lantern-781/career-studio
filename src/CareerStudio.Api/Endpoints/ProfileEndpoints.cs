using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Profiles.DataObjects;
using CareerStudio.Modules.Profiles.Managers;
using CareerStudio.Modules.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CareerStudio.Api.Endpoints;

public static class ProfileEndpoints
{
    public const string ImportRateLimitPolicy = "imports";

    public static RouteGroupBuilder MapProfileEndpoints(this RouteGroupBuilder api)
    {
        api.MapGet("/profile", async (ProfileManager svc, HttpContext http, CancellationToken ct) =>
        {
            var result = await svc.GetAsync(ct);
            ResumeEndpoints.SetETag(http, result.ETag);
            return Results.Ok(result.Value);
        });

        api.MapPut("/profile", async (SaveProfileRequest body, [FromHeader(Name = "If-Match")] string? ifMatch,
            ProfileManager svc, HttpContext http, CancellationToken ct) =>
        {
            var result = await svc.SaveAsync(body, ifMatch, ct);
            ResumeEndpoints.SetETag(http, result.ETag);
            return Results.Ok(result.Value);
        });

        api.MapPost("/profile/base-resume", async (SetBaseResumeRequest body, ProfileManager svc, HttpContext http, CancellationToken ct) =>
        {
            var result = await svc.SetBaseResumeAsync(body, ct);
            ResumeEndpoints.SetETag(http, result.ETag);
            return Results.Ok(result.Value);
        });

        api.MapGet("/profile/import", (ResumeImportManager svc) => Results.Ok(svc.Options));

        // Reads an uploaded resume and returns what it found; stores nothing. The body limit is raised for
        // this route only. Antiforgery tokens are not used anywhere in this API: unsafe requests are guarded
        // by the required client header (see ApiMiddleware), which a cross-site form post cannot send.
        api.MapPost("/profile/import/resume", async (IFormFile? file, ResumeImportManager svc, CancellationToken ct) =>
            {
                if (file is null) throw ValidationFailedException.For("file", "Choose a file to upload.");
                if (file.Length > ResumeTextReader.MaxBytes) throw new FileTooLargeException(ResumeTextReader.MaxBytes);
                using var buffer = new MemoryStream((int)file.Length);
                await file.CopyToAsync(buffer, ct);
                return Results.Ok(await svc.ReadAsync(buffer.ToArray(), ct));
            })
            .DisableAntiforgery()
            .WithMetadata(new RequestSizeLimitAttribute(ResumeTextReader.MaxBytes + 64 * 1024))
            .RequireRateLimiting(ImportRateLimitPolicy);

        // Reference data: the same for every user, but still behind authentication like the rest of the API.
        api.MapGet("/roles", (string? search, RoleCatalog roles) =>
            Results.Ok(new { items = roles.Search(search) }));

        api.MapGet("/roles/{code}/skills", (string code, RoleCatalog roles) =>
            Results.Ok(roles.SkillsFor(code) ?? throw new NotFoundException("Role")));

        // POST because the list of names can be long; it reads only and changes nothing.
        api.MapPost("/skills/related", (RelatedSkillsRequest body, RelatedSkills related) =>
        {
            var names = body.Names ?? [];
            if (names.Count > RelatedSkills.MaxNames)
                throw ValidationFailedException.For("names", $"Send at most {RelatedSkills.MaxNames} skill names.");
            return Results.Ok(new { items = related.Suggest(names) });
        });

        return api;
    }
}
