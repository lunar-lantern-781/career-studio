using System.Security.Cryptography;
using System.Text;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Inbox.DataObjects;
using CareerStudio.Modules.Inbox.Managers;
using Microsoft.Extensions.Options;

namespace CareerStudio.Api.Endpoints;

public static class MailEndpoints
{
    /// <summary>Job requirements from email, for the signed-in account (ADR 0039).</summary>
    public static RouteGroupBuilder MapMailEndpoints(this RouteGroupBuilder api)
    {
        var g = api.MapGroup("/mail");
        g.MapGet("/", async (MailManager svc, CancellationToken ct) => Results.Ok(await svc.GetAsync(ct)));
        g.MapPut("/auto-prepare", async (SetAutoPrepareRequest? body, MailManager svc, CancellationToken ct) => Results.Ok(await svc.SetAutoPrepareAsync(body, ct)));
        g.MapPut("/gmail/promotions", async (SetPromotionsRequest? body, MailManager svc, CancellationToken ct) => Results.Ok(await svc.SetPromotionsAsync(body, ct)));
        g.MapPut("/digest", async (SetDigestRequest? body, MailManager svc, CancellationToken ct) => Results.Ok(await svc.SetDigestAsync(body, ct)));
        g.MapDelete("/", async (MailManager svc, CancellationToken ct) =>
        {
            await svc.DeleteAllAsync(ct);
            return Results.NoContent();
        });

        // Connecting Gmail: the page asks where to send the person; Google sends them back to the callback, signed in as before.
        g.MapGet("/gmail/connect", (MailManager svc) => Results.Ok(new { url = svc.GmailConnectUrl() }));
        g.MapGet("/gmail/callback", async (string? code, string? state, string? error, MailManager svc, MailIntake intake, CancellationToken ct) =>
            Results.Redirect($"{intake.PublicUrl ?? ""}/me/email?gmail={await svc.GmailCallbackAsync(code, state, error, ct)}"));
        g.MapDelete("/gmail", async (MailManager svc, CancellationToken ct) => Results.Ok(await svc.GmailDisconnectAsync(ct)));
        g.MapPost("/check", async (MailManager svc, CancellationToken ct) => Results.Ok(await svc.CheckNowAsync(ct))).RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);

        g.MapGet("/leads", async (MailManager svc, CancellationToken ct) => Results.Ok(new { items = await svc.LeadsAsync(ct) }));
        g.MapGet("/leads/{id:guid}", async (Guid id, MailManager svc, CancellationToken ct) => Results.Ok(await svc.LeadAsync(id, ct)));
        g.MapPost("/leads/{id:guid}/add", async (Guid id, MailManager svc, CancellationToken ct) => Results.Ok(await svc.AddAsync(id, ct)));
        // Tailors the resume, writes the reply and leaves it in the person's Gmail as a draft. Several AI runs: the tighter limit.
        g.MapPost("/leads/{id:guid}/prepare", async (Guid id, MailPrepManager svc, CancellationToken ct) => Results.Ok(await svc.PrepareAsync(id, ct)))
            .RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);
        // The same preparation in the background, for the page that cannot wait a minute: answers at once, then the page asks how it is going. Never sends.
        g.MapPost("/leads/{id:guid}/prepare-start", async (Guid id, MailManager svc, ICurrentUser user, PrepareRunner runner, CancellationToken ct) =>
        {
            var finished = runner.Finished(user.UserId, id); // before the email is read, so what is read is at least as new as the run
            var lead = await svc.LeadAsync(id, ct);
            var preparedAt = await svc.PreparedAtAsync(lead, ct);
            if (finished && preparedAt is null) runner.ForgetFinished(user.UserId, id);
            return Results.Accepted($"/api/v1/mail/leads/{id}/prepare-status", runner.Start(user.UserId, id, lead.PositionId, preparedAt));
        }).RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);
        g.MapGet("/leads/{id:guid}/prepare-status", async (Guid id, MailManager svc, ICurrentUser user, PrepareRunner runner, CancellationToken ct) =>
        {
            var finished = runner.Finished(user.UserId, id);
            var lead = await svc.LeadAsync(id, ct);
            var preparedAt = await svc.PreparedAtAsync(lead, ct);
            if (finished && preparedAt is null) runner.ForgetFinished(user.UserId, id);
            return Results.Ok(runner.Status(user.UserId, id, lead.PositionId, preparedAt));
        });
        g.MapPost("/leads/{id:guid}/dismiss", async (Guid id, MailManager svc, CancellationToken ct) => Results.Ok(await svc.DismissAsync(id, true, ct)));
        g.MapPost("/leads/{id:guid}/restore", async (Guid id, MailManager svc, CancellationToken ct) => Results.Ok(await svc.DismissAsync(id, false, ct)));
        return api;
    }

    /// <summary>
    /// The two doors that are not for people: the service that receives forwarded mail hands each email over,
    /// and the scheduler starts the morning run. Neither has a session; each must send a secret that only it
    /// and this application know. Without a secret configured, the door does not exist.
    /// </summary>
    public static WebApplication MapMailHooks(this WebApplication app)
    {
        app.MapPost("/hooks/mail/inbound", async (HttpRequest http, InboundEmailRequest? body, MailIntake intake, IOptions<MailOptions> options, CancellationToken ct) =>
        {
            if (!Allowed(http, options.Value.InboundSecret)) return Results.NotFound();
            if (body is null) return Results.BadRequest();
            // Always the same answer, whatever became of the email: the sender learns nothing about who has an address.
            await intake.ReceiveForwardAsync(body, ct);
            return Results.Accepted();
        }).AllowAnonymous().DisableAntiforgery();

        app.MapPost("/hooks/mail/run", async (HttpRequest http, MailIntake intake, IOptions<MailOptions> options, CancellationToken ct) =>
        {
            // Only the scheduler calls this, and it sends a header: the secret is never taken from the address here.
            if (!Allowed(http, options.Value.RunSecret, fromAddress: false)) return Results.NotFound();
            var (ran, sent) = await intake.RunDueAsync(ct);
            return Results.Ok(new { ran, sent });
        }).AllowAnonymous().DisableAntiforgery();
        return app;
    }

    // The secret comes in a header (or, for a service that can only be given an address, in the query string).
    private static bool Allowed(HttpRequest http, string secret, bool fromAddress = true)
    {
        secret = MailOptions.Given(secret);
        if (secret.Length < 16) return false;
        var given = http.Headers["X-CareerStudio-Hook"].FirstOrDefault() ?? (fromAddress ? http.Query["key"].FirstOrDefault() : null) ?? "";
        return CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(given), Encoding.UTF8.GetBytes(secret));
    }
}
