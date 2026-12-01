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

        g.MapDelete("/{id:guid}", async (Guid id, ResumeManager svc, CancellationToken ct) =>
        {
            await svc.DeleteAsync(id, ct);
            return Results.NoContent();
        });

        api.MapGet("/templates", async (TemplateManager svc, CancellationToken ct) =>
            Results.Ok(new { items = await svc.ListActiveAsync(ct) }));

        return api;
    }

    internal static void SetETag(HttpContext http, string etag) => http.Response.Headers.ETag = $"\"{etag}\"";
}
