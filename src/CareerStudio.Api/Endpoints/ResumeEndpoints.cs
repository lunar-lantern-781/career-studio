using CareerStudio.Modules.Exports.Managers;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Resumes.DataObjects;
using CareerStudio.Modules.Resumes.Managers;
using CareerStudio.Modules.Templates.Managers;
using Microsoft.AspNetCore.Mvc;

namespace CareerStudio.Api.Endpoints;

public static class ResumeEndpoints
{
    public static RouteGroupBuilder MapResumeEndpoints(this RouteGroupBuilder api)
    {
        var g = api.MapGroup("/resumes");

        g.MapGet("/", async (string? search, string? sort, string? status, int? page, int? pageSize, ResumeManager svc, CancellationToken ct) =>
            Results.Ok(await svc.ListAsync(new ListResumesQuery(search, sort, status, page ?? 1, pageSize ?? 20), ct)));

        g.MapPost("/", async (CreateResumeRequest body, [FromHeader(Name = "Idempotency-Key")] string? idempotencyKey,
            ResumeManager svc, HttpContext http, CancellationToken ct) =>
        {
            var result = await svc.CreateAsync(body, idempotencyKey, ct);
            SetETag(http, result.ETag);
            var location = $"/api/v1/resumes/{result.Value.Id}";
            return result.Replayed ? Results.Ok(result.Value) : Results.Created(location, result.Value);
        });

        g.MapGet("/{id:guid}", async (Guid id, ResumeManager svc, HttpContext http, CancellationToken ct) =>
        {
            var result = await svc.GetAsync(id, ct);
            SetETag(http, result.ETag);
            return Results.Ok(result.Value);
        });

        g.MapPut("/{id:guid}", async (Guid id, SaveResumeRequest body, [FromHeader(Name = "If-Match")] string? ifMatch,
            ResumeManager svc, HttpContext http, CancellationToken ct) =>
        {
            var result = await svc.SaveAsync(id, body, ifMatch, ct);
            SetETag(http, result.ETag);
            return Results.Ok(result.Value);
        });

        g.MapPatch("/{id:guid}", async (Guid id, PatchResumeRequest body, [FromHeader(Name = "If-Match")] string? ifMatch,
            ResumeManager svc, HttpContext http, CancellationToken ct) =>
        {
            var result = await svc.PatchAsync(id, body, ifMatch, ct);
            SetETag(http, result.ETag);
            return Results.Ok(result.Value);
        });

        g.MapPost("/{id:guid}/duplicate", async (Guid id, [FromBody] DuplicateResumeRequest? body,
            ResumeManager svc, HttpContext http, CancellationToken ct) =>
        {
            var result = await svc.DuplicateAsync(id, body, ct);
            SetETag(http, result.ETag);
            return Results.Created($"/api/v1/resumes/{result.Value.Id}", result.Value);
        });

        g.MapPost("/{id:guid}/archive", async (Guid id, ResumeManager svc, CancellationToken ct) =>
            Results.Ok(await svc.ArchiveAsync(id, ct)));

        g.MapPost("/{id:guid}/restore", async (Guid id, ResumeManager svc, CancellationToken ct) =>
            Results.Ok(await svc.RestoreAsync(id, ct)));

        g.MapGet("/{id:guid}/revisions", async (Guid id, ResumeManager svc, CancellationToken ct) =>
            Results.Ok(new { items = await svc.ListRevisionsAsync(id, ct) }));

        g.MapGet("/{id:guid}/revisions/{revisionId:guid}", async (Guid id, Guid revisionId, ResumeManager svc, CancellationToken ct) =>
            Results.Ok(await svc.GetRevisionAsync(id, revisionId, ct)));

        // The resume as a file, made on request from the saved revision. Word unless ?format=pdf.
        g.MapGet("/{id:guid}/download", async (Guid id, string? format, DownloadManager svc, HttpContext http, CancellationToken ct) =>
        {
            var file = await svc.DownloadAsync(id, format, ct);
            http.Response.Headers.CacheControl = "no-store";
            return Results.File(file.Bytes, file.ContentType, file.FileName);
        });

        // The person's own Word file, kept so tailored copies can keep its formatting.
        g.MapGet("/{id:guid}/source-file", async (Guid id, SourceFileManager svc, CancellationToken ct) =>
            Results.Ok(new { sourceFile = await svc.GetAsync(id, ct) }));

        // The kept file itself, shown inline so its owner can look at it before downloading anything.
        g.MapGet("/{id:guid}/source-file/content", async (Guid id, SourceFileManager svc, HttpContext http, CancellationToken ct) =>
        {
            var file = await svc.ContentAsync(id, ct);
            http.Response.Headers.CacheControl = "no-store";
            var disposition = new Microsoft.Net.Http.Headers.ContentDispositionHeaderValue("inline");
            disposition.SetHttpFileName(file.FileName);
            http.Response.Headers.ContentDisposition = disposition.ToString();
            return Results.Bytes(file.Bytes, file.ContentType);
        });

        g.MapPost("/{id:guid}/source-file", async (Guid id, IFormFile? file, SourceFileManager svc, CancellationToken ct) =>
            {
                if (file is null) throw ValidationFailedException.For("file", "Choose a file to upload.");
                if (file.Length > ResumeTextReader.MaxBytes) throw new FileTooLargeException(ResumeTextReader.MaxBytes);
                using var buffer = new MemoryStream((int)file.Length);
                await file.CopyToAsync(buffer, ct);
                return Results.Ok(new { sourceFile = await svc.AttachAsync(id, buffer.ToArray(), file.FileName, ct) });
            })
            .DisableAntiforgery()
            .WithMetadata(new RequestSizeLimitAttribute(ResumeTextReader.MaxBytes + 64 * 1024))
            .RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);

        g.MapDelete("/{id:guid}/source-file", async (Guid id, SourceFileManager svc, CancellationToken ct) =>
        {
            await svc.RemoveAsync(id, ct);
            return Results.NoContent();
        });

        // An archived resume can always be deleted. ?active=true deletes one that is not archived, for a caller that has
        // already had the deletion confirmed by the person.
        g.MapDelete("/{id:guid}", async (Guid id, bool? active, ResumeManager svc, CancellationToken ct) =>
        {
            await svc.DeleteAsync(id, ct, active == true);
            return Results.NoContent();
        });

        api.MapGet("/templates", async (TemplateManager svc, CancellationToken ct) =>
            Results.Ok(new { items = await svc.ListActiveAsync(ct) }));

        return api;
    }

    internal static void SetETag(HttpContext http, string etag) => http.Response.Headers.ETag = $"\"{etag}\"";
}
