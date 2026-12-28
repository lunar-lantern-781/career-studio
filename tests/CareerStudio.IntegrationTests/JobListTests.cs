using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Jobs.ExternalServices;
using CareerStudio.Modules.Inbox.DataObjects;
using CareerStudio.Modules.Inbox.ExternalServices;
using CareerStudio.Modules.Inbox.Managers;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CareerStudio.IntegrationTests;

/// <summary>The one Jobs list, and the email one-action that prepares a reply in the background.</summary>
public class JobListTests(MailFactory factory) : IClassFixture<MailFactory>
{
    private const string Jobs = "/api/v1/jobs";
    private const string Mail = "/api/v1/mail";

    private static GmailMessage Message(string id, string from = "Dana Lee <dana@fabrikam-staffing.example>") =>
        new(id, from, "Urgent requirement - Senior .NET Developer | Austin, TX", MailSamples.Requirement + $"\nReference: {id}", DateTime.UtcNow.AddMinutes(5))
            { ThreadId = "thread-" + id, MessageIdHeader = $"<{id}@fabrikam-staffing.example>", ReplyTo = "Recruiting <jobs@fabrikam-staffing.example>" };

    private async Task<(HttpClient Client, Guid UserId)> ConnectedAsync()
    {
        var (client, userId, _) = await factory.NewAccountAsync();
        factory.Gmail.AllowDrafts = true;
        var state = System.Web.HttpUtility.ParseQueryString(new Uri((await (await client.GetAsync($"{Mail}/gmail/connect")).ReadJsonAsync())["url"]!.GetValue<string>()).Query)["state"]!;
        Assert.Equal(HttpStatusCode.Redirect, (await client.GetAsync($"{Mail}/gmail/callback?code=good-code&state={Uri.EscapeDataString(state)}")).StatusCode);
        return (client, userId);
    }

    private async Task<string> LeadAsync(HttpClient client, string id)
    {
        factory.Gmail.Inbox.Clear();
        factory.Gmail.Inbox.Add(Message(id));
        await client.PostAsync($"{Mail}/check", null);
        return (await (await client.GetAsync($"{Mail}/leads")).ReadJsonAsync())["items"]!.AsArray().First(l => l!["status"]!.GetValue<string>() == "new")!["id"]!.GetValue<string>();
    }

    private Task Snapshot(Guid userId, string id, string title, string company, string? employment = null, string? source = "LinkedIn", DateTime? dismissed = null, DateTime? opened = null) =>
        factory.WithDbAsync(async db =>
        {
            var listing = new JobListing(id, title, company, "Austin, TX", false, null, source, "https://jobs.example/" + id, "Build things.", employment, null);
            db.Set<JobListingSnapshot>().Add(new JobListingSnapshot
            {
                Id = Guid.CreateVersion7(), UserId = userId, ListingId = id, ListingJson = JsonSerializer.Serialize(listing, new JsonSerializerOptions(JsonSerializerDefaults.Web)),
                CapturedAt = DateTime.UtcNow, LastOpenedAt = opened ?? DateTime.UtcNow, DismissedAt = dismissed,
            });
            return await db.SaveChangesAsync();
        });

    private static async Task<JsonObject> ListAsync(HttpClient client, string query = "") => await (await client.GetAsync(Jobs + query)).ReadJsonAsync();
    private static string[] Titles(JsonObject list) => list["items"]!.AsArray().Select(i => i!["title"]!.GetValue<string>()).ToArray();

    [Fact]
    public async Task Every_source_is_in_one_list_with_its_tag_and_the_filters_and_counts_agree()
    {
        var (client, userId) = await ConnectedAsync();
        await client.CreatePositionAsync("Pasted Role", "Pasted Co"); // a job made by hand: pasted
        await client.PostAsJsonAsync("/api/v1/positions", new { title = "From A Site", clientName = "Site Co", description = PositionTestText, applyUrl = "https://jobs.example/site-1" });
        var closed = await client.CreatePositionAsync("Closed Role", "Old Co");
        Assert.Equal(HttpStatusCode.OK, (await client.PutAsJsonAsync($"/api/v1/positions/{closed["id"]}/stage", new { stage = "closed" })).StatusCode);
        await LeadAsync(client, "L1");
        await Snapshot(userId, "listing-a", "Opened Listing", "Northwind Staffing");

        var all = await ListAsync(client);
        Assert.Equal(5, all["total"]!.GetValue<int>());
        var rows = all["items"]!.AsArray().ToDictionary(i => i!["title"]!.GetValue<string>(), i => i!.AsObject());
        // The new job email comes first, with the red-dot flag and who sent it.
        Assert.Equal("lead", all["items"]![0]!["kind"]!.GetValue<string>());
        var lead = all["items"]![0]!.AsObject();
        Assert.Equal(("email", "Dana Lee", true), (lead["source"]!.GetValue<string>(), lead["sourceLabel"]!.GetValue<string>(), lead["isNew"]!.GetValue<bool>()));
        Assert.Null(lead["stage"]);
        Assert.Equal("pasted", rows["Pasted Role"]["source"]!.GetValue<string>());
        Assert.Equal(("position", "saved"), (rows["Pasted Role"]["kind"]!.GetValue<string>(), rows["Pasted Role"]["stage"]!.GetValue<string>()));
        Assert.Equal("search", rows["From A Site"]["source"]!.GetValue<string>());
        Assert.Equal(("listing", "search", "vendor"), (rows["Opened Listing"]["kind"]!.GetValue<string>(), rows["Opened Listing"]["source"]!.GetValue<string>(), rows["Opened Listing"]["kindOfJob"]!.GetValue<string>()));
        Assert.Equal("closed", rows["Closed Role"]["stage"]!.GetValue<string>());

        var counts = all["counts"]!;
        Assert.Equal((5, 2, 1, 2, 1), (counts["all"]!.GetValue<int>(), counts["search"]!.GetValue<int>(), counts["email"]!.GetValue<int>(), counts["saved"]!.GetValue<int>(), counts["closed"]!.GetValue<int>()));
        Assert.Equal(["From A Site", "Opened Listing"], Titles(await ListAsync(client, "?filter=search")).Order().ToArray());
        Assert.Single(Titles(await ListAsync(client, "?filter=email")));
        Assert.Equal(["From A Site", "Pasted Role"], Titles(await ListAsync(client, "?filter=saved")).Order().ToArray());
        Assert.Equal(["Closed Role"], Titles(await ListAsync(client, "?filter=closed")));
        Assert.Equal(["Opened Listing"], Titles(await ListAsync(client, "?kind=vendor")));
        Assert.Empty((await ListAsync(client, "?kind=government"))["items"]!.AsArray());
        // Once the email is added it is one row, the job, still tagged as email.
        var leadId = lead["leadId"]!.GetValue<string>();
        await client.PostAsync($"{Mail}/leads/{leadId}/add", null);
        var after = await ListAsync(client, "?filter=email");
        var added = Assert.Single(after["items"]!.AsArray())!;
        Assert.Equal(("position", false), (added["kind"]!.GetValue<string>(), added["isNew"]!.GetValue<bool>()));
        Assert.Equal(5, (await ListAsync(client))["total"]!.GetValue<int>());
    }

    private const string PositionTestText = "Build and run services in C# with SQL Server for a bank. You will own delivery.";

    [Fact]
    public async Task A_stage_change_on_a_job_shows_in_the_list_and_a_delete_removes_the_row_through_the_existing_paths()
    {
        var (client, _) = await ConnectedAsync();
        var job = await client.CreatePositionAsync("Moves Along", "Co");
        var id = job["id"]!.GetValue<string>();
        await client.PutAsJsonAsync($"/api/v1/positions/{id}/stage", new { stage = "interviewing" });
        var row = (await ListAsync(client))["items"]![0]!;
        Assert.Equal(("interviewing", "interviewing"), (row["stage"]!.GetValue<string>(), row["pipeline"]!.GetValue<string>()));
        Assert.Empty((await ListAsync(client, "?filter=saved"))["items"]!.AsArray());
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/v1/positions/{id}")).StatusCode);
        Assert.Equal(0, (await ListAsync(client))["total"]!.GetValue<int>());
    }

    [Fact]
    public async Task Dismissed_rows_are_hidden_unless_asked_for_and_come_back_with_their_flag()
    {
        var (client, userId) = await ConnectedAsync();
        var lead = await LeadAsync(client, "D1");
        await Snapshot(userId, "listing-d", "Dismissed Listing", "Contoso");
        await Snapshot(userId, "listing-k", "Kept Listing", "Contoso");
        await client.PostAsync($"{Mail}/leads/{lead}/dismiss", null);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync("/api/v1/job-search/listings/listing-d/dismiss", null)).StatusCode);

        Assert.Equal(["Kept Listing"], Titles(await ListAsync(client)));
        var gone = await ListAsync(client, "?dismissed=true");
        Assert.Equal(2, gone["total"]!.GetValue<int>());
        Assert.All(gone["items"]!.AsArray(), i => Assert.True(i!["dismissed"]!.GetValue<bool>()));
        Assert.DoesNotContain(gone["items"]!.AsArray(), i => i!["isNew"]!.GetValue<bool>());
        // Undo brings it back.
        await client.PostAsync($"{Mail}/leads/{lead}/restore", null);
        Assert.Equal(2, (await ListAsync(client))["total"]!.GetValue<int>());
    }

    [Fact]
    public async Task A_long_list_is_paged_without_gaps_or_repeats_and_never_sideways()
    {
        var (client, userId) = await ConnectedAsync();
        for (var i = 0; i < 120; i++) await Snapshot(userId, $"bulk-{i:000}", $"Role {i:000}", "Bulk Co", opened: DateTime.UtcNow.AddMinutes(-i));
        var first = await ListAsync(client);
        Assert.Equal((120, 1, 50, true), (first["total"]!.GetValue<int>(), first["page"]!.GetValue<int>(), first["pageSize"]!.GetValue<int>(), first["hasMore"]!.GetValue<bool>()));
        var seen = new List<string>(Titles(first));
        var second = await ListAsync(client, "?page=2");
        var third = await ListAsync(client, "?page=3");
        seen.AddRange(Titles(second));
        seen.AddRange(Titles(third));
        Assert.Equal((50, 20, false), (Titles(second).Length, Titles(third).Length, third["hasMore"]!.GetValue<bool>()));
        Assert.Equal(120, seen.Distinct().Count());
        Assert.Equal("Role 000", seen[0]); // newest first
        Assert.Equal(10, (await ListAsync(client, "?pageSize=10"))["items"]!.AsArray().Count);
        Assert.Equal(100, (await ListAsync(client, "?pageSize=5000"))["items"]!.AsArray().Count); // capped
        Assert.Empty((await ListAsync(client, "?page=99"))["items"]!.AsArray());
    }

    [Fact]
    public async Task The_list_is_the_callers_own_and_a_bad_filter_is_refused()
    {
        var (mine, userId) = await ConnectedAsync();
        var lead = await LeadAsync(mine, "O1");
        await mine.CreatePositionAsync("Mine Only", "Co");
        await Snapshot(userId, "listing-o", "My Listing", "Co");
        var (other, _, _) = await factory.NewAccountAsync();
        Assert.Equal(0, (await ListAsync(other))["total"]!.GetValue<int>());
        // Someone else's email cannot be started or looked at.
        await (await other.PostAsync($"{Mail}/leads/{lead}/prepare-start", null)).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        await (await other.GetAsync($"{Mail}/leads/{lead}/prepare-status")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await mine.GetAsync(Jobs + "?filter=everything")).StatusCode);
        Assert.Equal(HttpStatusCode.UnprocessableEntity, (await mine.GetAsync(Jobs + "?kind=startup")).StatusCode);
    }

    [Fact]
    public async Task The_one_action_answers_at_once_prepares_in_the_background_and_never_sends_mail()
    {
        var (client, _) = await ConnectedAsync();
        await client.SetBaseResumeAsync();
        var lead = await LeadAsync(client, "A1");
        Assert.Equal("idle", (await (await client.GetAsync($"{Mail}/leads/{lead}/prepare-status")).ReadJsonAsync())["state"]!.GetValue<string>());
        var sent = factory.MailSender.Sent.Count;
        var drafts = factory.Gmail.Drafts.Count;

        var started = await client.PostAsync($"{Mail}/leads/{lead}/prepare-start", null);
        Assert.Equal(HttpStatusCode.Accepted, started.StatusCode);
        Assert.Contains($"/mail/leads/{lead}/prepare-status", started.Headers.Location!.ToString());
        Assert.Contains((await started.ReadJsonAsync())["state"]!.GetValue<string>(), new[] { "running", "done" });

        JsonObject status;
        var until = DateTime.UtcNow.AddSeconds(90);
        do
        {
            await Task.Delay(300);
            status = await (await client.GetAsync($"{Mail}/leads/{lead}/prepare-status")).ReadJsonAsync();
        } while (status["state"]!.GetValue<string>() == "running" && DateTime.UtcNow < until);

        Assert.Equal(("done", "draft", 5, 5), (status["state"]!.GetValue<string>(), status["step"]!.GetValue<string>(), status["stepNumber"]!.GetValue<int>(), status["steps"]!.GetValue<int>()));
        Assert.NotNull(status["positionId"]);
        var prepared = await (await client.GetAsync($"{Mail}/leads/{lead}")).ReadJsonAsync();
        Assert.True(prepared["hasDraft"]!.GetValue<bool>());
        Assert.Equal(drafts + 1, factory.Gmail.Drafts.Count);
        // Drafted, never sent; the reply is on the job.
        Assert.Equal(sent, factory.MailSender.Sent.Count);
        Assert.NotNull((await (await client.GetAsync($"/api/v1/positions/{status["positionId"]!.GetValue<string>()}/reply")).ReadJsonAsync())["reply"]);
        // Asking again once it is done does not start a second run.
        Assert.Equal("done", (await (await client.PostAsync($"{Mail}/leads/{lead}/prepare-start", null)).ReadJsonAsync())["state"]!.GetValue<string>());
        Assert.Equal(drafts + 1, factory.Gmail.Drafts.Count);
    }

    [Fact]
    public async Task A_finished_background_run_is_not_done_any_more_once_its_job_is_deleted()
    {
        var (client, _) = await ConnectedAsync();
        await client.SetBaseResumeAsync();
        var lead = await LeadAsync(client, "A3");
        async Task<JsonObject> FinishAsync()
        {
            var until = DateTime.UtcNow.AddSeconds(60);
            while (true)
            {
                var s = await (await client.GetAsync($"{Mail}/leads/{lead}/prepare-status")).ReadJsonAsync();
                if (s["state"]!.GetValue<string>() != "running" || DateTime.UtcNow > until) return s;
                await Task.Delay(100);
            }
        }
        await client.PostAsync($"{Mail}/leads/{lead}/prepare-start", null);
        var first = await FinishAsync();
        Assert.Equal("done", first["state"]!.GetValue<string>());
        var position = first["positionId"]!.GetValue<string>();
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/v1/positions/{position}")).StatusCode);

        // The run is still remembered, but its reply went with the job: starting again really prepares, and ends with a reply on the new job.
        Assert.Equal("running", (await (await client.PostAsync($"{Mail}/leads/{lead}/prepare-start", null)).ReadJsonAsync())["state"]!.GetValue<string>());
        var second = await FinishAsync();
        Assert.Equal("done", second["state"]!.GetValue<string>());
        Assert.NotEqual(position, second["positionId"]!.GetValue<string>());
        Assert.NotNull((await (await client.GetAsync($"/api/v1/positions/{second["positionId"]!.GetValue<string>()}/reply")).ReadJsonAsync())["reply"]);

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/v1/positions/{second["positionId"]!.GetValue<string>()}")).StatusCode);
        Assert.Equal("idle", (await (await client.GetAsync($"{Mail}/leads/{lead}/prepare-status")).ReadJsonAsync())["state"]!.GetValue<string>());
    }

    [Fact]
    public async Task A_run_that_ends_just_after_the_email_was_read_is_done_with_its_job()
    {
        var (client, userId) = await ConnectedAsync();
        await client.SetBaseResumeAsync();
        var lead = Guid.Parse(await LeadAsync(client, "A4"));
        var runner = factory.Services.GetRequiredService<PrepareRunner>();
        var reads = 0;
        async Task<(Guid?, DateTime?)> ReadAsync()
        {
            reads++;
            var now = await factory.WithDbAsync(db => db.Set<JobLead>().AsNoTracking().Where(l => l.Id == lead).Select(l => new { l.PositionId, l.PreparedAt }).SingleAsync());
            if (reads > 1) return (now.PositionId, now.PreparedAt);
            // The first time: the email is read before the work has made anything, and the answer is put together after the work has ended.
            await client.PostAsync($"{Mail}/leads/{lead}/prepare-start", null);
            var until = DateTime.UtcNow.AddSeconds(60);
            while (!runner.Finished(userId, lead) && DateTime.UtcNow < until) await Task.Delay(50);
            return (now.PositionId, now.PreparedAt);
        }
        var status = await runner.CurrentAsync(userId, lead, start: false, ReadAsync);
        Assert.Equal("done", status.State);
        Assert.NotNull(status.PositionId);
        Assert.Equal(2, reads);
    }

    [Fact]
    public async Task A_run_that_cannot_finish_says_why_and_keeps_the_job()
    {
        var (client, _) = await ConnectedAsync(); // no resume uploaded
        var lead = await LeadAsync(client, "A2");
        var sent = factory.MailSender.Sent.Count;
        await client.PostAsync($"{Mail}/leads/{lead}/prepare-start", null);
        JsonObject status;
        var until = DateTime.UtcNow.AddSeconds(60);
        do
        {
            await Task.Delay(300);
            status = await (await client.GetAsync($"{Mail}/leads/{lead}/prepare-status")).ReadJsonAsync();
        } while (status["state"]!.GetValue<string>() == "running" && DateTime.UtcNow < until);
        Assert.Equal(("failed", "base_resume_missing"), (status["state"]!.GetValue<string>(), status["errorCode"]!.GetValue<string>()));
        Assert.Contains("resume", status["message"]!.GetValue<string>());
        Assert.Equal(sent, factory.MailSender.Sent.Count);
    }

    [Fact]
    public async Task A_deleted_search_job_does_not_come_back_in_the_list_as_opened()
    {
        var (client, userId) = await ConnectedAsync();
        await Snapshot(userId, "listing-kept-job", "Kept Search Job", "Contoso", "full-time");
        var position = await client.CreatePositionAsync("Kept Search Job");
        var id = Guid.Parse(position["id"]!.GetValue<string>());
        await factory.WithDbAsync(async db =>
        {
            (await db.Set<JobListingSnapshot>().SingleAsync(s => s.UserId == userId && s.ListingId == "listing-kept-job")).PositionId = id;
            return await db.SaveChangesAsync();
        });
        Assert.Equal(["Kept Search Job"], Titles(await ListAsync(client)));
        Assert.Equal("position", (await ListAsync(client))["items"]![0]!["kind"]!.GetValue<string>());

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/v1/positions/{id}")).StatusCode);
        Assert.Empty(Titles(await ListAsync(client)));
        Assert.Empty(Titles(await ListAsync(client, "?filter=search")));
        Assert.False(await factory.WithDbAsync(db => db.Set<JobListingSnapshot>().AnyAsync(s => s.UserId == userId && s.PositionId == id)));

        // A result left behind by an older delete (it still names the job that is gone) does not come back either.
        await Snapshot(userId, "listing-left-behind", "Left Behind", "Contoso");
        await factory.WithDbAsync(async db =>
        {
            (await db.Set<JobListingSnapshot>().SingleAsync(s => s.UserId == userId && s.ListingId == "listing-left-behind")).PositionId = Guid.NewGuid();
            return await db.SaveChangesAsync();
        });
        Assert.Empty(Titles(await ListAsync(client)));
    }

    [Fact]
    public async Task Dismissed_results_do_not_crowd_out_live_ones_and_the_list_is_counted_and_paged_in_the_database()
    {
        var (client, userId) = await ConnectedAsync();
        await factory.WithDbAsync(async db =>
        {
            var web = new JsonSerializerOptions(JsonSerializerDefaults.Web);
            // 320 dismissed results, all newer than the 3 live ones, each with a long description.
            for (var i = 0; i < 320; i++)
            {
                var listing = new JobListing("d" + i, "Dismissed " + i, "Contoso", "Austin, TX", false, null, "LinkedIn", "https://jobs.example/d" + i, new string('x', 4000), "full-time", null);
                db.Set<JobListingSnapshot>().Add(new JobListingSnapshot { Id = Guid.CreateVersion7(), UserId = userId, ListingId = "d" + i, ListingJson = JsonSerializer.Serialize(listing, web), CapturedAt = DateTime.UtcNow, LastOpenedAt = DateTime.UtcNow.AddMinutes(-i), DismissedAt = DateTime.UtcNow });
            }
            for (var i = 0; i < 3; i++)
            {
                var listing = new JobListing("l" + i, "Live " + i, i == 0 ? "Insight Global" : "Contoso", "Austin, TX", false, null, "LinkedIn", "https://jobs.example/l" + i, new string('y', 4000), "full-time", null);
                db.Set<JobListingSnapshot>().Add(new JobListingSnapshot { Id = Guid.CreateVersion7(), UserId = userId, ListingId = "l" + i, ListingJson = JsonSerializer.Serialize(listing, web), CapturedAt = DateTime.UtcNow, LastOpenedAt = DateTime.UtcNow.AddDays(-30 - i) });
            }
            return await db.SaveChangesAsync();
        });
        var live = await ListAsync(client);
        Assert.Equal(["Live 0", "Live 1", "Live 2"], Titles(live));
        Assert.Equal(3, live["counts"]!["all"]!.GetValue<int>());
        Assert.Equal(["Live 0"], Titles(await ListAsync(client, "?kind=vendor"))); // the kind chip still works on the narrow columns
        var gone = await ListAsync(client, "?dismissed=true&pageSize=100&page=4");
        Assert.Equal((320, 20, false), (gone["total"]!.GetValue<int>(), gone["items"]!.AsArray().Count, gone["hasMore"]!.GetValue<bool>()));

        // What the database was asked: one count and one page (OFFSET/FETCH), and no listing text read (the stored JSON is only used inside JSON_VALUE and ISJSON).
        var seen = new List<string>();
        var connection = await factory.WithDbAsync(db => Task.FromResult(db.Database.GetConnectionString()!));
        var options = new DbContextOptionsBuilder<CareerStudio.Modules.Shared.Persistence.CareerStudioDbContext>().UseSqlServer(connection).AddInterceptors(new CaptureSql(seen)).Options;
        await using (var db = new CareerStudio.Modules.Shared.Persistence.CareerStudioDbContext(options))
            await new CareerStudio.Modules.Jobs.Managers.JobListManager(db, new Me(userId)).ListAsync("all", null, false, 1, 50, CancellationToken.None);
        Assert.Equal(2, seen.Count);
        Assert.Contains(seen, q => q.Contains("OFFSET") && q.Contains("FETCH NEXT"));
        Assert.Contains(seen, q => q.Contains("COUNT("));
        Assert.All(seen, q => Assert.DoesNotContain("ListingJson", System.Text.RegularExpressions.Regex.Replace(q, @"(JSON_VALUE|ISJSON)\([^)]*\)", "")));
    }

    private sealed class Me(Guid id) : CareerStudio.Modules.Identity.Managers.ICurrentUser { public Guid UserId => id; }

    private sealed class CaptureSql(List<string> seen) : Microsoft.EntityFrameworkCore.Diagnostics.DbCommandInterceptor
    {
        public override async ValueTask<Microsoft.EntityFrameworkCore.Diagnostics.InterceptionResult<System.Data.Common.DbDataReader>> ReaderExecutingAsync(
            System.Data.Common.DbCommand command, Microsoft.EntityFrameworkCore.Diagnostics.CommandEventData eventData, Microsoft.EntityFrameworkCore.Diagnostics.InterceptionResult<System.Data.Common.DbDataReader> result, CancellationToken ct = default)
        {
            lock (seen) seen.Add(command.CommandText);
            return await base.ReaderExecutingAsync(command, eventData, result, ct);
        }
    }

    [Fact]
    public async Task One_damaged_or_oversized_stored_listing_does_not_fail_the_list_or_blank_a_title()
    {
        var (client, userId) = await ConnectedAsync();
        await Snapshot(userId, "ok-1", "Good Listing", "Contoso");
        await factory.WithDbAsync(async db =>
        {
            var web = new JsonSerializerOptions(JsonSerializerDefaults.Web);
            db.Set<JobListingSnapshot>().Add(new JobListingSnapshot { Id = Guid.CreateVersion7(), UserId = userId, ListingId = "bad-1", ListingJson = "{ this is not json", CapturedAt = DateTime.UtcNow, LastOpenedAt = DateTime.UtcNow });
            var huge = new JobListing("huge-1", new string('T', 5000), new string('C', 5000), "Austin, TX", false, null, "LinkedIn", "https://jobs.example/huge", "Build things.", "full-time", null);
            db.Set<JobListingSnapshot>().Add(new JobListingSnapshot { Id = Guid.CreateVersion7(), UserId = userId, ListingId = "huge-1", ListingJson = JsonSerializer.Serialize(huge, web), CapturedAt = DateTime.UtcNow, LastOpenedAt = DateTime.UtcNow });
            return await db.SaveChangesAsync();
        });
        var response = await client.GetAsync(Jobs);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var titles = Titles(await response.ReadJsonAsync());
        Assert.Contains("Good Listing", titles);
        Assert.All(titles, t => Assert.NotEmpty(t)); // a title that is too long to read is shown as "Untitled job", never blank
        Assert.Equal(2, titles.Length); // the damaged one is left out
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync(Jobs + "?kind=vendor")).StatusCode);
    }
}
