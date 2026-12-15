using CareerStudio.Modules.Network.DataObjects;
using CareerStudio.Modules.Network.Managers;

namespace CareerStudio.Api.Endpoints;

/// <summary>Recruiters and networking for a job seeker (ADR 0051). Everything is the signed-in person's own; nothing is ever sent from here.</summary>
public static class NetworkEndpoints
{
    public static RouteGroupBuilder MapNetworkEndpoints(this RouteGroupBuilder api)
    {
        var g = api.MapGroup("/network").WithTags("Network");
        g.MapGet("", async (NetworkManager svc, CancellationToken ct) => Results.Ok(await svc.OverviewAsync(ct)));

        g.MapGet("/contacts", async (NetworkManager svc, CancellationToken ct) => Results.Ok(new { items = await svc.ContactsAsync(ct) }));
        g.MapPost("/contacts", async (ContactRequest? body, NetworkManager svc, CancellationToken ct) => Results.Ok(await svc.AddAsync(body, ct)));
        // Keeps a published contact, or a recruiter who emailed about a job, in the person's list.
        g.MapPost("/contacts/save", async (SaveContactRequest? body, NetworkManager svc, CancellationToken ct) => Results.Ok(await svc.SaveAsync(body, ct)));
        g.MapPut("/contacts/{id:guid}", async (Guid id, ContactRequest? body, NetworkManager svc, CancellationToken ct) => Results.Ok(await svc.UpdateAsync(id, body, ct)));
        g.MapDelete("/contacts/{id:guid}", async (Guid id, NetworkManager svc, CancellationToken ct) =>
        {
            await svc.DeleteAsync(id, ct);
            return Results.NoContent();
        });
        g.MapPut("/contacts/{id:guid}/jobs", async (Guid id, LinkJobRequest? body, NetworkManager svc, CancellationToken ct) => Results.Ok(await svc.LinkAsync(id, body, ct)));

        // Writing a message costs an AI call: it shares the tighter limit of the costlier operations.
        g.MapPost("/contacts/{id:guid}/messages", async (Guid id, WriteOutreachRequest? body, NetworkManager svc, CancellationToken ct) => Results.Ok(await svc.WriteAsync(id, body, ct)))
            .RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);
        g.MapPost("/contacts/{id:guid}/reminders", async (Guid id, ReminderRequest? body, NetworkManager svc, CancellationToken ct) => Results.Ok(await svc.AddReminderAsync(id, body, ct)));

        g.MapGet("/messages", async (Guid? contactId, NetworkManager svc, CancellationToken ct) => Results.Ok(new { items = await svc.MessagesAsync(contactId, ct) }));
        g.MapPut("/messages/{id:guid}", async (Guid id, OutreachUpdateRequest? body, NetworkManager svc, CancellationToken ct) => Results.Ok(await svc.UpdateMessageAsync(id, body, ct)));
        g.MapDelete("/messages/{id:guid}", async (Guid id, NetworkManager svc, CancellationToken ct) =>
        {
            await svc.DeleteMessageAsync(id, ct);
            return Results.NoContent();
        });
        // A draft in the person's own Gmail. Nothing is sent.
        g.MapPost("/messages/{id:guid}/draft", async (Guid id, NetworkManager svc, CancellationToken ct) => Results.Ok(await svc.DraftAsync(id, ct)))
            .RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);

        g.MapGet("/reminders", async (bool? all, NetworkManager svc, CancellationToken ct) => Results.Ok(new { items = await svc.RemindersAsync(all == true, ct) }));
        g.MapPut("/reminders/{id:guid}", async (Guid id, ReminderDoneRequest? body, NetworkManager svc, CancellationToken ct) => Results.Ok(await svc.CompleteReminderAsync(id, body?.Done != false, ct)));
        g.MapDelete("/reminders/{id:guid}", async (Guid id, NetworkManager svc, CancellationToken ct) =>
        {
            await svc.DeleteReminderAsync(id, ct);
            return Results.NoContent();
        });

        // Finding people: published contacts, recruiters who emailed, and LinkedIn searches to open. Costs nothing.
        g.MapGet("/search", async (string? company, string? role, string? industry, string? specialization, string? location, NetworkManager svc, CancellationToken ct) =>
            Results.Ok(await svc.SearchAsync(company, role, industry, specialization, location, ct)));
        api.MapGet("/positions/{id:guid}/recruiters", async (Guid id, NetworkManager svc, CancellationToken ct) => Results.Ok(await svc.ForPositionAsync(id, ct)));
        return api;
    }
}

public sealed record ReminderDoneRequest(bool? Done);
