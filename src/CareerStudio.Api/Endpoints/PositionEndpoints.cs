using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Jobs.Managers;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Shared;
using Microsoft.AspNetCore.Mvc;

namespace CareerStudio.Api.Endpoints;

public static class PositionEndpoints
{
    public static RouteGroupBuilder MapPositionEndpoints(this RouteGroupBuilder api)
    {
        // Temporary: how long each AI call took and how many tokens it used, to compare models. No prompts or answers are kept.
        api.MapGet("/ai-budget", async (CareerStudio.Modules.Ai.Managers.AiBudget budget, CancellationToken ct) => Results.Ok(await budget.GetAsync(ct)));
        // Job listings from the listings service (ADR 0029). Shares the tighter limit of the costlier operations.
        api.MapGet("/job-search/defaults", async (JobSearchManager svc, CancellationToken ct) => Results.Ok(await svc.DefaultsAsync(ct)));
        // The newest kept listings for the person's opening search, for the start page. Never costs a search.
        // A listing opened from a search is kept for the person, so its page opens after the service stops listing it (no job is made).
        api.MapPost("/job-search/listings/{id}/open", async (string id, JobSearchManager svc, CancellationToken ct) => Results.Ok(await svc.OpenListingAsync(id, ct)))
            .RequireRateLimiting(ProfileEndpoints.ListingRateLimitPolicy);
        api.MapPost("/job-search/listings/{id}/dismiss", async (string id, JobSearchManager svc, CancellationToken ct) => Results.Ok(await svc.DismissListingAsync(id, true, ct)))
            .RequireRateLimiting(ProfileEndpoints.ListingRateLimitPolicy);
        api.MapDelete("/job-search/listings/{id}/dismiss", async (string id, JobSearchManager svc, CancellationToken ct) => Results.Ok(await svc.DismissListingAsync(id, false, ct)))
            .RequireRateLimiting(ProfileEndpoints.ListingRateLimitPolicy);
        // Open jobs like this one (ADR 0056): for a listing, and for a job the person keeps. Never an error for "not available": the answer says so.
        api.MapGet("/job-search/listings/{id}/similar", async (string id, JobSimilarManager svc, CancellationToken ct) => Results.Ok(await svc.ForListingAsync(id, ct)))
            .RequireRateLimiting(ProfileEndpoints.ListingRateLimitPolicy);
        api.MapGet("/positions/{id:guid}/similar", async (Guid id, JobSimilarManager svc, CancellationToken ct) => Results.Ok(await svc.ForPositionAsync(id, ct)))
            .RequireRateLimiting(ProfileEndpoints.ListingRateLimitPolicy);
        api.MapGet("/job-search/dismissed", async (JobSearchManager svc, CancellationToken ct) => Results.Ok(new { items = await svc.DismissedAsync(ct) }));
        // What needs the person and what is new, in numbers (the bar's count and the page agree). endOfDay: where the person's day ends, as an ISO time.
        // The one list of the person's jobs, every source in one query: ?filter=all|search|email|saved|closed&kind=direct|vendor|government&dismissed=true&page=1&pageSize=50.
        api.MapGet("/jobs", async (string? filter, string? kind, bool? dismissed, int? page, int? pageSize, JobListManager svc, CancellationToken ct) =>
            Results.Ok(await svc.ListAsync(filter, kind, dismissed == true, page, pageSize, ct)));
        api.MapGet("/today", async (DateTime? endOfDay, TodayManager svc, CancellationToken ct) => Results.Ok(await svc.GetAsync(endOfDay, ct)));
        api.MapGet("/job-search/latest", async (JobSearchManager svc, CancellationToken ct) => Results.Ok(await svc.LatestAsync(ct)));
        // A preview of interview preparation for a visitor (a free try session): from a job description, or a role, skill or topic.
        api.MapPost("/interview-prep/preview", async (PrepPreviewRequest? body, InterviewPrepManager svc, CancellationToken ct) => Results.Ok(await svc.PreviewAsync(body, ct)))
            .RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);
        // A few listings for a visitor trying the application without an account (a free try session), within small limits.
        api.MapGet("/job-search/preview", async (string? keywords, string? location, JobSearchManager svc, CancellationToken ct) =>
            Results.Ok(await svc.PreviewAsync(keywords, location, ct))).RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);
        // One of those listings in full. A free try opens a small number of different ones; it never costs a search.
        api.MapGet("/job-search/preview/listing", async (string? keywords, string? location, string? id, JobSearchManager svc, CancellationToken ct) =>
            Results.Ok(await svc.OpenPreviewAsync(keywords, location, id, ct))).RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);
        api.MapGet("/job-search", async (string? keywords, string? skills, string? location, bool? remote, string? posted, int? page, string? type, JobSearchManager svc, CancellationToken ct) =>
            Results.Ok(await svc.SearchAsync(keywords, skills, location, remote == true, posted, page, ct, type)))
            .RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);

        // Jobs read from employers' own boards (ADR 0048): the registry and the reading are for the owner only,
        // who is the one to say a board may be read. Anyone else is answered as if these did not exist.
        var boards = api.MapGroup("/job-inventory");
        boards.MapGet("", async (JobInventoryManager svc, CancellationToken ct) => Results.Ok(await svc.GetAsync(ct)));
        boards.MapPost("/seed", async (JobInventoryManager svc, CancellationToken ct) => Results.Ok(await svc.SeedAsync(ct)));
        boards.MapPost("/employers", async (AddEmployerRequest? body, JobInventoryManager svc, CancellationToken ct) => Results.Ok(await svc.AddAsync(body, ct)));
        boards.MapPut("/employers/{id:guid}", async (Guid id, EnableEmployerRequest? body, JobInventoryManager svc, CancellationToken ct) =>
            Results.Ok(await svc.EnableAsync(id, body?.Enabled == true, ct)));
        boards.MapPut("/employers", async (EnableEmployerRequest? body, JobInventoryManager svc, CancellationToken ct) =>
            Results.Ok(await svc.EnableAsync(null, body?.Enabled == true, ct, body?.ConfirmedOnly == true)));
        // Discovery: check the next employers in the directory for a board (answers at once, checks behind).
        boards.MapPost("/discover", async (JobInventoryManager svc, CancellationToken ct) => Results.Accepted(value: await svc.DiscoverAsync(ct)))
            .WithName("DiscoverEmployers").WithSummary("Owner only. Checks the next employers in the directory for a board on a supported system.")
            .RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);
        // The Acquisition Control Center's numbers.
        boards.MapGet("/metrics", async (JobInventoryManager svc, CancellationToken ct) => Results.Ok(await svc.MetricsAsync(ct)))
            .WithName("GetAcquisitionMetrics").WithSummary("Owner only. Real acquisition numbers: jobs, duplicates, freshness, source health, discovery and cost.");
        boards.MapPost("/run", async (RunInventoryRequest? body, JobInventoryManager svc, CancellationToken ct) => Results.Accepted(value: await svc.RunAsync(body?.EmployerId, ct)))
            .RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);

        // App-wide figures (what every account's AI work cost): for the owner only.
        api.MapGet("/ai-usage", async (CareerStudio.Modules.Ai.BusinessObjects.AiUsageLog log, CareerStudio.Modules.Identity.Managers.AccountManager accounts,
            CareerStudio.Modules.Identity.Managers.ICurrentUser me, CancellationToken ct) =>
            await accounts.IsOwnerAsync(me.UserId, ct) ? Results.Ok(new { calls = log.Recent(), totals = log.Totals() }) : throw new NotFoundException());

        // How resumes relate to jobs (base, tailored for a job, uploaded for a job), for arranging the resume library.
        api.MapGet("/resume-links", async (PositionManager svc, CancellationToken ct) => Results.Ok(await svc.ResumeLinksAsync(ct)));

        // The person's standing answers for recruiters (work authorization, availability, location), used in replies.
        api.MapGet("/reply-details", async (ReplyManager svc, CancellationToken ct) => Results.Ok(await svc.GetDetailsAsync(ct)));
        api.MapPut("/reply-details", async (CareerStudio.Modules.Jobs.BusinessObjects.ReplyDetails body, ReplyManager svc, CancellationToken ct) =>
            Results.Ok(await svc.SaveDetailsAsync(body, ct)));

        // Progress through the Learning Studio's lessons (ADR 0030), kept with the account.
        api.MapGet("/learning/progress", async (CareerStudio.Modules.Learning.Managers.LearningManager svc, CancellationToken ct) => Results.Ok(new { items = await svc.ListAsync(ct) }));
        api.MapPut("/learning/progress/{lesson}", async (string lesson, CareerStudio.Modules.Learning.DataObjects.SaveLessonProgressRequest? body,
            CareerStudio.Modules.Learning.Managers.LearningManager svc, CancellationToken ct) => Results.Ok(await svc.ReachAsync(lesson, body, ct)));
        api.MapDelete("/learning/progress", async (CareerStudio.Modules.Learning.Managers.LearningManager svc, CancellationToken ct) =>
        {
            await svc.ResetAsync(ct);
            return Results.NoContent();
        });

        // A person's portfolio (ADR 0042): theirs to edit, and public only once they publish it.
        api.MapGet("/portfolio", async (CareerStudio.Modules.Portfolios.Managers.PortfolioManager svc, CancellationToken ct) => Results.Ok(await svc.GetAsync(ct)));
        api.MapGet("/portfolio/from-resume", async (CareerStudio.Modules.Portfolios.Managers.PortfolioManager svc, CancellationToken ct) => Results.Ok(await svc.FromResumeAsync(ct)));
        api.MapPut("/portfolio", async (CareerStudio.Modules.Portfolios.DataObjects.SavePortfolioRequest? body, CareerStudio.Modules.Portfolios.Managers.PortfolioManager svc, CancellationToken ct) =>
            Results.Ok(await svc.SaveAsync(body, ct)));
        api.MapPost("/portfolio/publish", async (CareerStudio.Modules.Portfolios.DataObjects.PublishPortfolioRequest? body, CareerStudio.Modules.Portfolios.Managers.PortfolioManager svc, CancellationToken ct) =>
            Results.Ok(await svc.PublishAsync(body?.Published ?? true, ct)));
        api.MapDelete("/portfolio", async (CareerStudio.Modules.Portfolios.Managers.PortfolioManager svc, CancellationToken ct) =>
        {
            await svc.DeleteAsync(ct);
            return Results.NoContent();
        });
        // The one address anyone may read without signing in: a portfolio its owner has published. It says nothing
        // of the account, and one that is not published answers exactly as one that does not exist.
        api.MapGet("/public/portfolios/{slug}", async (string slug, CareerStudio.Modules.Portfolios.Managers.PortfolioManager svc, CancellationToken ct) =>
            Results.Ok(await svc.PublicAsync(slug, ct))).AllowAnonymous();

        // Running a learner's program on the code-running service (ADR 0031). Shares the tighter limit of the costlier operations.
        api.MapGet("/learning/run", async (CareerStudio.Modules.Learning.Managers.CodeRunManager svc, CancellationToken ct) => Results.Ok(await svc.StatusAsync(ct)));
        api.MapPost("/learning/run", async (CareerStudio.Modules.Learning.DataObjects.RunCodeRequest? body, CareerStudio.Modules.Learning.Managers.CodeRunManager svc, CancellationToken ct) =>
            Results.Ok(await svc.RunAsync(body, ct))).RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);

        // Lessons written by AI: read by every account once published; written, published and removed by the owner only.
        var lessons = api.MapGroup("/learning/lessons");
        lessons.MapGet("/", async (CareerStudio.Modules.Learning.Managers.LessonWriterManager svc, CancellationToken ct) => Results.Ok(new { items = await svc.ListAsync(ct) }));
        lessons.MapPost("/", async (CareerStudio.Modules.Learning.DataObjects.WriteLessonRequest? body, CareerStudio.Modules.Learning.Managers.LessonWriterManager svc, CancellationToken ct) =>
            Results.Ok(await svc.WriteAsync(body, ct))).RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);
        lessons.MapPost("/{id:guid}/publish", async (Guid id, CareerStudio.Modules.Learning.Managers.LessonWriterManager svc, CancellationToken ct) => Results.Ok(await svc.PublishAsync(id, ct)));
        lessons.MapPost("/{id:guid}/unpublish", async (Guid id, CareerStudio.Modules.Learning.Managers.LessonWriterManager svc, CancellationToken ct) => Results.Ok(await svc.UnpublishAsync(id, ct)));
        lessons.MapDelete("/{id:guid}", async (Guid id, CareerStudio.Modules.Learning.Managers.LessonWriterManager svc, CancellationToken ct) =>
        {
            await svc.DeleteAsync(id, ct);
            return Results.NoContent();
        });

        var g = api.MapGroup("/positions");

        g.MapGet("/{id:guid}/reply", async (Guid id, ReplyManager svc, CancellationToken ct) => Results.Ok(await svc.GetAsync(id, ct)));

        // Writes a reply to the recruiter for this position. Nothing is sent: the text is returned for the person to send.
        g.MapPost("/{id:guid}/reply", async (Guid id, WriteReplyRequest body, ReplyManager svc, CancellationToken ct) => Results.Ok(await svc.WriteAsync(id, body, ct)))
            .RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);

        // Preparation for the interview for this position (ADR 0033): what the role expects, what to prepare, what may be asked.
        g.MapGet("/{id:guid}/prep", async (Guid id, InterviewPrepManager svc, CancellationToken ct) => Results.Ok(new { prep = await svc.GetAsync(id, ct) }));
        g.MapPost("/{id:guid}/prep", async (Guid id, InterviewPrepManager svc, CancellationToken ct) => Results.Ok(await svc.PrepareAsync(id, ct)))
            .RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);

        // Explains one topic of the preparation in depth, and keeps the explanation with it.
        g.MapPost("/{id:guid}/prep/explain", async (Guid id, ExplainTopicRequest? body, InterviewPrepManager svc, CancellationToken ct) => Results.Ok(await svc.ExplainAsync(id, body, ct)))
            .RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);

        // Adds further questions or topics to the preparation, when the person asks for more.
        g.MapPost("/{id:guid}/prep/more", async (Guid id, MorePrepRequest? body, InterviewPrepManager svc, CancellationToken ct) => Results.Ok(await svc.MoreAsync(id, body, ct)))
            .RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);

        // Writes a full answer to one question of the preparation, and keeps it with the question.
        g.MapPost("/{id:guid}/prep/answer", async (Guid id, AnswerQuestionRequest? body, InterviewPrepManager svc, CancellationToken ct) => Results.Ok(await svc.AnswerAsync(id, body, ct)))
            .RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);

        g.MapGet("/", async (PositionManager svc, CancellationToken ct) =>
            Results.Ok(new { items = await svc.ListAsync(ct), aiEnabled = svc.AiEnabled }));

        g.MapPost("/", async (CreatePositionRequest body, PositionManager svc, CancellationToken ct) =>
        {
            var created = await svc.CreateAsync(body, ct);
            return Results.Created($"/api/v1/positions/{created.Id}", created);
        });

        // One step from a listing: the job (or the one already made for that posting) and a tailoring proposal. The job is kept if the proposal fails.
        g.MapPost("/from-listing", async (CreatePositionRequest? body, PositionListingManager svc, CancellationToken ct) => Results.Ok(await svc.TailorAsync(body, ct)))
            .RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);

        g.MapGet("/{id:guid}", async (Guid id, PositionManager svc, CancellationToken ct) => Results.Ok(await svc.GetAsync(id, ct)));

        // ?resumes=true also deletes the resumes made for this position (tailored for it, or uploaded for it).
        g.MapDelete("/{id:guid}", async (Guid id, bool? resumes, PositionManager svc, CancellationToken ct) =>
        {
            await svc.DeleteAsync(id, ct, resumes == true);
            return Results.NoContent();
        });

        // Runs the agent (or basic analysis). Shares the tighter budget used for other costly operations.
        g.MapPost("/{id:guid}/analysis", async (Guid id, PositionManager svc, CancellationToken ct) => Results.Ok(await svc.AnalyzeAsync(id, ct)))
            .RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);

        // The person's own answers about gaps: saved to their profile as skills, and the analysis is scored again. No AI.
        g.MapPost("/{id:guid}/analysis/confirm", async (Guid id, ConfirmExperienceRequest body, PositionManager svc, CancellationToken ct) =>
            Results.Ok(await svc.ConfirmExperienceAsync(id, body, ct)));

        // Looks the client up on the web (AI provider with web search). Costly, so it shares the tighter budget.
        g.MapPost("/{id:guid}/client-research", async (Guid id, bool? fresh, PositionManager svc, CancellationToken ct) => Results.Ok(await svc.ResearchClientAsync(id, ct, fresh == true)))
            .RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);

        // Tailoring: propose changes to the base resume for this position, then create a resume from the accepted ones.
        g.MapGet("/{id:guid}/tailoring", async (Guid id, TailoringManager svc, PositionManager positions, CancellationToken ct) =>
            Results.Ok(new { tailoring = await svc.LatestAsync(id, ct), aiEnabled = positions.AiEnabled }));

        // ?fresh=true asks the AI agent again; otherwise wording it already proposed for this resume and job is used again.
        g.MapPost("/{id:guid}/tailoring", async (Guid id, bool? fresh, TailoringManager svc, CancellationToken ct) => Results.Ok(await svc.ProposeAsync(id, ct, fresh == true)))
            .RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);

        g.MapPost("/{id:guid}/tailoring/{tailoringId:guid}/apply",
            async (Guid id, Guid tailoringId, ApplyTailoringRequest body, TailoringManager svc, CancellationToken ct) =>
                Results.Ok(await svc.ApplyAsync(id, tailoringId, body, ct)));

        // After the resume is made: change which of the applied changes are in use. No AI; edits made by hand are kept.
        g.MapPut("/{id:guid}/tailoring/{tailoringId:guid}/decisions",
            async (Guid id, Guid tailoringId, AdjustTailoringRequest? body, TailoringManager svc, CancellationToken ct) =>
                Results.Ok(await svc.AdjustAsync(id, tailoringId, body, ct)));

        // A resume uploaded for this position only, to tailor from instead of the profile's base resume.
        // Reading it uses the AI reader, so it shares the tighter budget; the body limit is raised for this route.
        g.MapPost("/{id:guid}/base-resume", async (Guid id, IFormFile? file, JobResumeManager svc, CancellationToken ct) =>
            {
                if (file is null) throw ValidationFailedException.For("file", "Choose a file to upload.");
                if (file.Length > ResumeTextReader.MaxBytes) throw new FileTooLargeException(ResumeTextReader.MaxBytes);
                using var buffer = new MemoryStream((int)file.Length);
                await file.CopyToAsync(buffer, ct);
                return Results.Ok(await svc.UploadAsync(id, buffer.ToArray(), file.FileName, ct));
            })
            .DisableAntiforgery()
            .WithMetadata(new RequestSizeLimitAttribute(ResumeTextReader.MaxBytes + 64 * 1024))
            .RequireRateLimiting(ProfileEndpoints.ImportRateLimitPolicy);

        // Where the person's application stands. Their own record.
        // "You said you sent it": the person's word that they sent the stored reply, with its date. Nothing is sent from here.
        g.MapPut("/{id:guid}/reply/sent", async (Guid id, SetReplySentRequest? body, ReplyManager svc, CancellationToken ct) => Results.Ok(await svc.SetSentAsync(id, body, ct)));

        // Sending the reply on the person's click (decision of 2026-12-17): the preview, then one send. There is no recipient in the request.
        g.MapGet("/{id:guid}/reply/send-preview", async (Guid id, CareerStudio.Modules.Inbox.Managers.ReplySendManager svc, CancellationToken ct) => Results.Ok(await svc.PreviewAsync(id, ct)));
        g.MapPost("/{id:guid}/reply/send", async (Guid id, System.Text.Json.JsonElement body, CareerStudio.Modules.Inbox.Managers.ReplySendManager svc, CancellationToken ct) =>
            Results.Ok(await svc.SendAsync(id, body, ct)));
        // The person's own word about a send that was not confirmed ("it was sent" / "it was not sent"). Sends nothing.
        g.MapPost("/{id:guid}/reply/send-resolve", async (Guid id, System.Text.Json.JsonElement body, CareerStudio.Modules.Inbox.Managers.ReplySendManager svc, CancellationToken ct) =>
            Results.Ok(await svc.ResolveAsync(id, body, ct)));

        g.MapPut("/{id:guid}/stage", async (Guid id, SetStageRequest? body, PositionManager svc, CancellationToken ct) => Results.Ok(await svc.SetStageAsync(id, body, ct)));
        g.MapPut("/{id:guid}/page-target", async (Guid id, SetPageTargetRequest body, JobResumeManager svc, CancellationToken ct) =>
            Results.Ok(await svc.SetPageTargetAsync(id, body.Pages, ct)));

        g.MapPut("/{id:guid}/experiences", async (Guid id, SetExperiencesRequest body, JobResumeManager svc, CancellationToken ct) =>
            Results.Ok(await svc.SetExperiencesAsync(id, body, ct)));

        g.MapDelete("/{id:guid}/base-resume", async (Guid id, JobResumeManager svc, CancellationToken ct) => Results.Ok(await svc.ClearAsync(id, ct)));

        return api;
    }
}
