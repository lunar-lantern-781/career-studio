using CareerStudio.Modules.Resumes.DataObjects;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Profiles.DataObjects;
using CareerStudio.Modules.Profiles.Managers;
using CareerStudio.Modules.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CareerStudio.Api.Endpoints;

public static class ProfileEndpoints
{
    public const string ImportRateLimitPolicy = "imports";
    public const string ListingRateLimitPolicy = "listings";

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


        // One record at a time, each with the profile's ETag (ADR 0054). The whole profile comes back with its new ETag.
        MapRecords<SaveExperienceRequest>(api, "experience", (m, b, i, ct) => m.CreateExperienceAsync(b, i, ct), (m, id, b, i, ct) => m.UpdateExperienceAsync(id, b, i, ct),
            (m, id, i, ct) => m.DeleteExperienceAsync(id, i, ct), (m, b, i, ct) => m.ReorderExperienceAsync(b, i, ct));
        MapRecords<SaveProjectRequest>(api, "projects", (m, b, i, ct) => m.CreateProjectAsync(b, i, ct), (m, id, b, i, ct) => m.UpdateProjectAsync(id, b, i, ct),
            (m, id, i, ct) => m.DeleteProjectAsync(id, i, ct), (m, b, i, ct) => m.ReorderProjectsAsync(b, i, ct));
        MapRecords<SaveEducationRequest>(api, "education", (m, b, i, ct) => m.CreateEducationAsync(b, i, ct), (m, id, b, i, ct) => m.UpdateEducationAsync(id, b, i, ct),
            (m, id, i, ct) => m.DeleteEducationAsync(id, i, ct), (m, b, i, ct) => m.ReorderEducationAsync(b, i, ct));
        MapRecords<SaveCertificationRequest>(api, "certifications", (m, b, i, ct) => m.CreateCertificationAsync(b, i, ct), (m, id, b, i, ct) => m.UpdateCertificationAsync(id, b, i, ct),
            (m, id, i, ct) => m.DeleteCertificationAsync(id, i, ct), (m, b, i, ct) => m.ReorderCertificationsAsync(b, i, ct));

        // "Fill from my base resume": a proposal built from the stored resume (no AI, nothing stored), then the reviewed items applied.
        api.MapGet("/profile/import/base-resume", async (ProfileImportRecordsManager svc, CancellationToken ct) => Results.Ok(await svc.PreviewBaseResumeAsync(ct)));
        api.MapPost("/profile/import/apply", async (ApplyProfileImportRequest? body, [FromHeader(Name = "If-Match")] string? ifMatch,
            ProfileImportRecordsManager svc, HttpContext http, CancellationToken ct) => Respond(http, await svc.ApplyAsync(body, ifMatch, ct)));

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

        // Suggestions while typing in Profile > Education (ADR 0057). Reference data, in memory; the typed text is never
        // logged or sent anywhere, and the same global rate limit as /roles applies.
        api.MapGet("/institutions", (string? search, EducationCatalog education) =>
            Results.Ok(new { items = education.Institutions.Search(search) }));
        api.MapGet("/degrees", (string? search, EducationCatalog education) =>
            Results.Ok(new { items = education.Degrees.Search(search) }));
        api.MapGet("/fields-of-study", (string? search, EducationCatalog education) =>
            Results.Ok(new { items = education.FieldsOfStudy.Search(search) }));

        api.MapGet("/roles/{code}/skills", (string code, RoleCatalog roles) =>
            Results.Ok(roles.SkillsFor(code) ?? throw new NotFoundException("That role")));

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

    private static IResult Respond(HttpContext http, WithETag<ProfileDto> result)
    {
        ResumeEndpoints.SetETag(http, result.ETag);
        return Results.Ok(result.Value);
    }

    private static void MapRecords<TRequest>(RouteGroupBuilder api, string name,
        Func<ProfileRecordsManager, TRequest?, string?, CancellationToken, Task<WithETag<ProfileDto>>> create,
        Func<ProfileRecordsManager, Guid, TRequest?, string?, CancellationToken, Task<WithETag<ProfileDto>>> update,
        Func<ProfileRecordsManager, Guid, string?, CancellationToken, Task<WithETag<ProfileDto>>> delete,
        Func<ProfileRecordsManager, ReorderRequest?, string?, CancellationToken, Task<WithETag<ProfileDto>>> reorder)
        where TRequest : class
    {
        var route = $"/profile/{name}";
        api.MapPost(route, async (TRequest? body, [FromHeader(Name = "If-Match")] string? ifMatch, ProfileRecordsManager svc, HttpContext http, CancellationToken ct) =>
            Respond(http, await create(svc, body, ifMatch, ct)));
        api.MapPut(route + "/{id:guid}", async (Guid id, TRequest? body, [FromHeader(Name = "If-Match")] string? ifMatch, ProfileRecordsManager svc, HttpContext http, CancellationToken ct) =>
            Respond(http, await update(svc, id, body, ifMatch, ct)));
        api.MapDelete(route + "/{id:guid}", async (Guid id, [FromHeader(Name = "If-Match")] string? ifMatch, ProfileRecordsManager svc, HttpContext http, CancellationToken ct) =>
            Respond(http, await delete(svc, id, ifMatch, ct)));
        api.MapPut(route + "/order", async (ReorderRequest? body, [FromHeader(Name = "If-Match")] string? ifMatch, ProfileRecordsManager svc, HttpContext http, CancellationToken ct) =>
            Respond(http, await reorder(svc, body, ifMatch, ct)));
    }
}
