using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Jobs.Managers;

namespace CareerStudio.Api.Endpoints;

public static class PositionEndpoints
{
    public static RouteGroupBuilder MapPositionEndpoints(this RouteGroupBuilder api)
    {
        var g = api.MapGroup("/positions");

        g.MapGet("/", async (PositionManager svc, CancellationToken ct) =>
            Results.Ok(new { items = await svc.ListAsync(ct), aiEnabled = svc.AiEnabled }));

        g.MapPost("/", async (CreatePositionRequest body, PositionManager svc, CancellationToken ct) =>
        {
            var created = await svc.CreateAsync(body, ct);
            return Results.Created($"/api/v1/positions/{created.Id}", created);
        });

        g.MapGet("/{id:guid}", async (Guid id, PositionManager svc, CancellationToken ct) => Results.Ok(await svc.GetAsync(id, ct)));

        g.MapDelete("/{id:guid}", async (Guid id, PositionManager svc, CancellationToken ct) =>
        {
            await svc.DeleteAsync(id, ct);
            return Results.NoContent();
        });

        // Runs the agent (or basic analysis). Shares the tighter budget used for other costly operations.
        g.MapPost("/{id:guid}/analysis", async (Guid id, PositionManager svc, CancellationToken ct) => Results.Ok(await svc.AnalyzeAsync(id, ct)))
            .RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);

        // Looks the client up on the web (AI provider with web search). Costly, so it shares the tighter budget.
        g.MapPost("/{id:guid}/client-research", async (Guid id, PositionManager svc, CancellationToken ct) => Results.Ok(await svc.ResearchClientAsync(id, ct)))
            .RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);

        // Tailoring: propose changes to the base resume for this position, then create a resume from the accepted ones.
        g.MapGet("/{id:guid}/tailoring", async (Guid id, TailoringManager svc, PositionManager positions, CancellationToken ct) =>
            Results.Ok(new { tailoring = await svc.LatestAsync(id, ct), aiEnabled = positions.AiEnabled }));

        g.MapPost("/{id:guid}/tailoring", async (Guid id, TailoringManager svc, CancellationToken ct) => Results.Ok(await svc.ProposeAsync(id, ct)))
            .RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);

        g.MapPost("/{id:guid}/tailoring/{tailoringId:guid}/apply",
            async (Guid id, Guid tailoringId, ApplyTailoringRequest body, TailoringManager svc, CancellationToken ct) =>
                Results.Ok(await svc.ApplyAsync(id, tailoringId, body, ct)));

        return api;
    }
}
