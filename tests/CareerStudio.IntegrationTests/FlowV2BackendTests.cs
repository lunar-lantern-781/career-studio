using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using CareerStudio.Modules.Inbox.DataObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Jobs.ExternalServices;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.IntegrationTests;

/// <summary>Sprint 04, story 2 backend: the stage track with dates, "you said you sent it", opened listings, and Today's counts.</summary>
public class FlowV2BackendTests(JobInventoryFactory factory) : IClassFixture<JobInventoryFactory>
{
    private const string Positions = PositionHelpers.Url;

    // The end of the person's day is given by the page; a time soon after now keeps these tests the same whatever hour they run at.
    private static string Today(DateTime endOfDay) => $"/api/v1/today?endOfDay={Uri.EscapeDataString(endOfDay.ToString("O"))}";

    private static async Task<JsonObject> StageAsync(HttpClient client, string id, string stage, DateTime? on = null)
    {
        var response = await client.PutAsJsonAsync($"{Positions}/{id}/stage", new { stage, on });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.ReadJsonAsync();
    }

    [Fact]
    public async Task The_stage_track_stores_when_each_stage_happened_and_moving_back_clears_what_has_not_happened()
    {
        var client = await factory.NewUserClientAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        var track = (await (await client.GetAsync($"{Positions}/{id}")).ReadJsonAsync())["track"]!;
        Assert.Equal(("saved", "saved"), (track["stage"]!.GetValue<string>(), track["pipeline"]!.GetValue<string>()));
        Assert.Null(track["appliedAt"]);

        var applied = (await StageAsync(client, id, "applied", DateTime.UtcNow.AddDays(-2)))["track"]!;
        Assert.Equal("applied", applied["stage"]!.GetValue<string>());
        Assert.InRange((DateTime.UtcNow - applied["appliedAt"]!.GetValue<DateTime>()).TotalDays, 1.9, 2.1);
        Assert.NotNull(applied["changedAt"]);

        // The interview's date is what the person gives; the day they applied is kept.
        var when = DateTime.UtcNow.AddDays(5);
        var interview = (await StageAsync(client, id, "interviewing", when))["track"]!;
        Assert.Equal(("interviewing", when.Date), (interview["stage"]!.GetValue<string>(), interview["interviewAt"]!.GetValue<DateTime>().Date));
        Assert.NotNull(interview["appliedAt"]);
        // Re-entering a stage with no date keeps the date already stored (Sprint 04 review M1); a date is never invented.
        Assert.Equal(when.Date, (await StageAsync(client, id, "interviewing"))["track"]!["interviewAt"]!.GetValue<DateTime>().Date);

        var offer = (await StageAsync(client, id, "offer"))["track"]!; // now, when none is given
        Assert.Equal("offer", offer["stage"]!.GetValue<string>());
        Assert.InRange((DateTime.UtcNow - offer["offerAt"]!.GetValue<DateTime>()).TotalMinutes, -1, 2);

        var closed = (await StageAsync(client, id, "closed"))["track"]!; // closing keeps what came before
        Assert.NotNull(closed["closedAt"]);
        Assert.NotNull(closed["offerAt"]);
        var reopened = (await StageAsync(client, id, "applied"))["track"]!; // moving to a stage clears the later dates
        Assert.Equal((null, null, null), (reopened["closedAt"]?.GetValue<DateTime>(), reopened["offerAt"]?.GetValue<DateTime>(), reopened["interviewAt"]?.GetValue<DateTime>()));
        var saved = (await StageAsync(client, id, "saved"))["track"]!;
        Assert.Null(saved["appliedAt"]);

        // The list carries the same.
        var row = (await (await client.GetAsync(Positions)).ReadJsonAsync())["items"]!.AsArray().Single()!;
        Assert.Equal(("saved", "saved"), (row["stage"]!.GetValue<string>(), row["pipeline"]!.GetValue<string>()));
    }

    [Fact]
    public async Task Stepping_back_to_a_stage_keeps_its_date_unless_a_new_one_is_given()
    {
        var client = await factory.NewUserClientAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        var appliedOn = DateTime.UtcNow.AddDays(-9);
        var interviewOn = DateTime.UtcNow.AddDays(4);
        await StageAsync(client, id, "applied", appliedOn);
        await StageAsync(client, id, "interviewing", interviewOn);

        var back = (await StageAsync(client, id, "applied"))["track"]!; // the stored date stays; the later one is cleared
        Assert.Equal(appliedOn.Date, back["appliedAt"]!.GetValue<DateTime>().Date);
        Assert.Null(back["interviewAt"]);

        var again = (await StageAsync(client, id, "applied", appliedOn.AddDays(3)))["track"]!; // an explicit date still sets it
        Assert.Equal(appliedOn.AddDays(3).Date, again["appliedAt"]!.GetValue<DateTime>().Date);
    }

    [Fact]
    public async Task Reopen_takes_a_closed_job_back_to_the_furthest_stage_its_dates_show_and_keeps_every_date()
    {
        var client = await factory.NewUserClientAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        var appliedOn = DateTime.UtcNow.AddDays(-9);
        var interviewOn = DateTime.UtcNow.AddDays(-3);

        // Closed from Saved: back to Saved.
        await StageAsync(client, id, "closed");
        var saved = (await StageAsync(client, id, "reopen"))["track"]!;
        Assert.Equal(("saved", null), (saved["stage"]!.GetValue<string>(), saved["closedAt"]?.GetValue<DateTime>()));

        await StageAsync(client, id, "applied", appliedOn);
        await StageAsync(client, id, "closed");
        var applied = (await StageAsync(client, id, "reopen"))["track"]!;
        Assert.Equal(("applied", appliedOn.Date), (applied["stage"]!.GetValue<string>(), applied["appliedAt"]!.GetValue<DateTime>().Date));
        Assert.Null(applied["closedAt"]);

        await StageAsync(client, id, "interviewing", interviewOn);
        await StageAsync(client, id, "closed");
        var interviewing = (await StageAsync(client, id, "reopen"))["track"]!;
        Assert.Equal(("interviewing", interviewOn.Date, appliedOn.Date), (interviewing["stage"]!.GetValue<string>(), interviewing["interviewAt"]!.GetValue<DateTime>().Date, interviewing["appliedAt"]!.GetValue<DateTime>().Date));

        await StageAsync(client, id, "offer");
        await StageAsync(client, id, "closed");
        var offer = (await StageAsync(client, id, "reopen"))["track"]!;
        Assert.Equal("offer", offer["stage"]!.GetValue<string>());
        Assert.NotNull(offer["offerAt"]);
        Assert.Null(offer["closedAt"]);

        // A job that is not closed is left as it is, and only the owner may reopen.
        Assert.Equal("offer", (await StageAsync(client, id, "reopen"))["track"]!["stage"]!.GetValue<string>());
        var other = await factory.NewUserClientAsync();
        await (await other.PutAsJsonAsync($"{Positions}/{id}/stage", new { stage = "reopen" })).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task A_stage_that_is_not_one_a_date_out_of_range_and_a_day_that_has_not_come_are_refused_and_only_the_owner_may_change_it()
    {
        var client = await factory.NewUserClientAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();

        foreach (var (stage, on) in new (string?, DateTime?)[] { ("tailored", null), ("rejected", null), (null, null), ("interviewing", DateTime.UtcNow.AddYears(5)), ("applied", DateTime.UtcNow.AddYears(-5)), ("applied", DateTime.UtcNow.AddDays(10)), ("closed", DateTime.UtcNow.AddDays(10)) })
            await (await client.PutAsJsonAsync($"{Positions}/{id}/stage", new { stage, on })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        Assert.Equal("saved", (await (await client.GetAsync($"{Positions}/{id}")).ReadJsonAsync())["stage"]!.GetValue<string>());

        var other = await factory.NewUserClientAsync();
        await (await other.PutAsJsonAsync($"{Positions}/{id}/stage", new { stage = "applied" })).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        Assert.Equal("saved", (await (await client.GetAsync($"{Positions}/{id}")).ReadJsonAsync())["stage"]!.GetValue<string>());
    }

    [Fact]
    public async Task Tailored_is_shown_for_a_saved_job_with_a_tailored_resume_and_nothing_is_stored_for_it()
    {
        var client = await factory.NewUserClientAsync();
        await client.SetBaseResumeAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        var proposal = await (await client.PostAsync($"{Positions}/{id}/tailoring", null)).ReadJsonAsync();
        var first = proposal["changes"]![0]!["id"]!.GetValue<string>();
        Assert.Equal("saved", (await (await client.GetAsync(Positions)).ReadJsonAsync())["items"]![0]!["pipeline"]!.GetValue<string>());

        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync($"{Positions}/{id}/tailoring/{proposal["id"]}/apply", new { accepted = new[] { first } })).StatusCode);

        var detail = await (await client.GetAsync($"{Positions}/{id}")).ReadJsonAsync();
        Assert.Equal(("saved", "tailored"), (detail["stage"]!.GetValue<string>(), detail["track"]!["pipeline"]!.GetValue<string>()));
        Assert.Equal("tailored", (await (await client.GetAsync(Positions)).ReadJsonAsync())["items"]![0]!["pipeline"]!.GetValue<string>());
        // Once the person moves it on, the stored stage shows.
        Assert.Equal("applied", (await StageAsync(client, id, "applied"))["track"]!["pipeline"]!.GetValue<string>());
    }

    [Fact]
    public async Task You_said_you_sent_it_is_the_persons_word_with_a_date_and_needs_a_reply_to_say_it_of()
    {
        var client = await factory.NewUserClientAsync();
        await client.SetBaseResumeAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        await (await client.PutAsJsonAsync($"{Positions}/{id}/reply/sent", new { sent = true })).AssertProblemAsync(HttpStatusCode.Conflict, "no_reply");
        await (await client.PutAsJsonAsync($"{Positions}/{id}/reply/sent", new { })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");

        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync($"{Positions}/{id}/reply", new { recruiterEmail = "" })).StatusCode);
        Assert.Null((await (await client.GetAsync($"{Positions}/{id}/reply")).ReadJsonAsync())["sentAt"]);

        var when = DateTime.UtcNow.AddDays(-1);
        var said = await (await client.PutAsJsonAsync($"{Positions}/{id}/reply/sent", new { sent = true, on = when })).ReadJsonAsync();
        Assert.InRange((DateTime.UtcNow - said["sentAt"]!.GetValue<DateTime>()).TotalDays, 0.9, 1.1);
        Assert.NotNull((await (await client.GetAsync($"{Positions}/{id}/reply")).ReadJsonAsync())["sentAt"]);
        await (await client.PutAsJsonAsync($"{Positions}/{id}/reply/sent", new { sent = true, on = DateTime.UtcNow.AddDays(9) })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");

        Assert.Null((await (await client.PutAsJsonAsync($"{Positions}/{id}/reply/sent", new { sent = false })).ReadJsonAsync())["sentAt"]);
        var other = await factory.NewUserClientAsync();
        await (await other.PutAsJsonAsync($"{Positions}/{id}/reply/sent", new { sent = true })).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
    }

    // ---- Listings opened ----

    private static JobListing Listing(string id, string description = "Build services in C#.") =>
        new(id, "Backend Engineer", "Fabrikam", "Chicago, IL, US", false, new DateTime(2026, 12, 1, 15, 0, 0, DateTimeKind.Utc), "LinkedIn", $"https://jobs.example/apply/{id}", description, "FULLTIME", "$120,000");

    private async Task<HttpClient> SearchedAsync(params JobListing[] listings)
    {
        factory.Jobs.Fail = false;
        factory.Jobs.Listings = listings;
        var client = await factory.NewUserClientAsync();
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/v1/job-search?keywords=Backend%20Engineer%20{Guid.NewGuid():N}")).StatusCode);
        return client;
    }

    private Task ExpireKeptSearchesAsync() => factory.WithDbAsync(db => db.Set<JobSearchResult>().ExecuteDeleteAsync());

    [Fact]
    public async Task An_opened_listing_still_opens_after_the_service_stops_listing_it_without_making_a_job()
    {
        var client = await SearchedAsync(Listing("snap-1"), Listing("snap-2"));
        var opened = await (await client.PostAsync("/api/v1/job-search/listings/snap-1/open", null)).ReadJsonAsync();
        Assert.Equal(("snap-1", false, null), (opened["listing"]!["id"]!.GetValue<string>(), opened["mayBeClosed"]!.GetValue<bool>(), opened["positionId"]?.GetValue<string>()));
        Assert.Empty((await (await client.GetAsync(Positions)).ReadJsonAsync())["items"]!.AsArray()); // opening keeps no job

        await ExpireKeptSearchesAsync();
        var later = await (await client.PostAsync("/api/v1/job-search/listings/snap-1/open", null)).ReadJsonAsync();
        Assert.Equal(("Backend Engineer", "Fabrikam", true), (later["listing"]!["title"]!.GetValue<string>(), later["listing"]!["company"]!.GetValue<string>(), later["mayBeClosed"]!.GetValue<bool>()));
        // One that was never opened is gone with the results; an invalid id is refused; nobody else sees the stored copy.
        await (await client.PostAsync("/api/v1/job-search/listings/snap-2/open", null)).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        await (await client.PostAsync("/api/v1/job-search/listings/a%22b/open", null)).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        var other = await factory.NewUserClientAsync();
        await (await other.PostAsync("/api/v1/job-search/listings/snap-1/open", null)).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task A_listing_is_kept_with_the_job_it_became_and_an_unkept_one_can_be_dismissed_and_brought_back()
    {
        var client = await SearchedAsync(Listing("keep-1"), Listing("keep-2"), Listing("keep-3"));
        foreach (var id in new[] { "keep-1", "keep-2", "keep-3" }) await client.PostAsync($"/api/v1/job-search/listings/{id}/open", null);

        // Not for me, and back again.
        var dismissed = await (await client.PostAsync("/api/v1/job-search/listings/keep-2/dismiss", null)).ReadJsonAsync();
        Assert.NotNull(dismissed["dismissedAt"]);
        Assert.Equal(["keep-2"], (await (await client.GetAsync("/api/v1/job-search/dismissed")).ReadJsonAsync())["items"]!.AsArray().Select(x => x!.GetValue<string>()));
        Assert.Null((await (await client.DeleteAsync("/api/v1/job-search/listings/keep-2/dismiss")).ReadJsonAsync())["dismissedAt"]);
        Assert.Empty((await (await client.GetAsync("/api/v1/job-search/dismissed")).ReadJsonAsync())["items"]!.AsArray());

        // Acting on a listing keeps the job and the listing's page becomes the job's.
        var made = await (await client.PostAsJsonAsync($"{Positions}/from-listing", new { title = "Backend Engineer", clientName = "Fabrikam", description = PositionHelpers.Description, applyUrl = "https://jobs.example/apply/keep-1", listingId = "keep-1" })).ReadJsonAsync();
        var reopened = await (await client.PostAsync("/api/v1/job-search/listings/keep-1/open", null)).ReadJsonAsync();
        Assert.Equal(made["positionId"]!.GetValue<string>(), reopened["positionId"]!.GetValue<string>());
        await (await client.PostAsync("/api/v1/job-search/listings/keep-1/dismiss", null)).AssertProblemAsync(HttpStatusCode.Conflict, "listing_kept");

        // The job is deleted: the listing is just a listing again.
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"{Positions}/{made["positionId"]!.GetValue<string>()}")).StatusCode);
        Assert.Null((await (await client.PostAsync("/api/v1/job-search/listings/keep-1/open", null)).ReadJsonAsync())["positionId"]);
    }

    [Fact]
    public async Task What_is_kept_is_cut_to_a_size_and_only_so_many_unkept_listings_are_held_for_a_person()
    {
        var client = await SearchedAsync(Listing("big-1", new string('x', 90_000)), Listing("new-1"));
        await client.PostAsync("/api/v1/job-search/listings/big-1/open", null);
        var stored = await factory.WithDbAsync(db => db.Set<JobListingSnapshot>().Where(s => s.ListingId == "big-1").Select(s => s.ListingJson.Length).SingleAsync());
        Assert.InRange(stored, 1, 30_000);

        // The person already holds the most there is room for: opening one more drops the one opened longest ago.
        var userId = await factory.WithDbAsync(db => db.Set<JobListingSnapshot>().Where(s => s.ListingId == "big-1").Select(s => s.UserId).SingleAsync());
        await factory.WithDbAsync(async db =>
        {
            for (var i = 0; i < 199; i++)
                db.Set<JobListingSnapshot>().Add(new JobListingSnapshot { Id = Guid.CreateVersion7(), UserId = userId, ListingId = $"old-{i}", ListingJson = "{}", CapturedAt = DateTime.UtcNow.AddDays(-10), LastOpenedAt = DateTime.UtcNow.AddDays(-10).AddMinutes(i) });
            return await db.SaveChangesAsync();
        });
        await client.PostAsync("/api/v1/job-search/listings/new-1/open", null);
        var held = await factory.WithDbAsync(db => db.Set<JobListingSnapshot>().Where(s => s.UserId == userId).Select(s => s.ListingId).ToListAsync());
        Assert.Equal(200, held.Count);
        Assert.DoesNotContain("old-0", held);
        Assert.Contains("new-1", held);
    }

    [Fact]
    public async Task A_not_for_me_mark_is_never_dropped_to_make_room()
    {
        var client = await SearchedAsync(Listing("mark-1"), Listing("new-2"));
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync("/api/v1/job-search/listings/mark-1/open", null)).StatusCode);
        Assert.True((await client.PostAsync("/api/v1/job-search/listings/mark-1/dismiss", null)).IsSuccessStatusCode);
        var userId = await factory.WithDbAsync(db => db.Set<JobListingSnapshot>().Where(s => s.ListingId == "mark-1").Select(s => s.UserId).SingleAsync());
        await factory.WithDbAsync(async db =>
        {
            // The dismissed one is the oldest of all; 198 others fill the rest.
            var mark = await db.Set<JobListingSnapshot>().SingleAsync(s => s.ListingId == "mark-1");
            mark.LastOpenedAt = DateTime.UtcNow.AddDays(-30);
            for (var i = 0; i < 199; i++)
                db.Set<JobListingSnapshot>().Add(new JobListingSnapshot { Id = Guid.CreateVersion7(), UserId = userId, ListingId = $"old-{i}", ListingJson = "{}", CapturedAt = DateTime.UtcNow.AddDays(-10), LastOpenedAt = DateTime.UtcNow.AddDays(-10).AddMinutes(i) });
            return await db.SaveChangesAsync();
        });
        await client.PostAsync("/api/v1/job-search/listings/new-2/open", null);
        var held = await factory.WithDbAsync(db => db.Set<JobListingSnapshot>().Where(s => s.UserId == userId).Select(s => s.ListingId).ToListAsync());
        Assert.Contains("mark-1", held);
        Assert.Contains("new-2", held);
        Assert.DoesNotContain("old-0", held);
    }

    // ---- Today ----

    [Fact]
    public async Task Today_counts_what_needs_the_person_and_what_is_new_and_the_bar_counts_only_the_first()
    {
        factory.Jobs.Listings = null;
        var client = await factory.NewUserClientAsync();
        await client.SetBaseResumeAsync();
        var empty = await (await client.GetAsync("/api/v1/today")).ReadJsonAsync();
        Assert.Equal((0, 0), (empty["needsYou"]!["total"]!.GetValue<int>(), empty["newJobs"]!["total"]!.GetValue<int>()));

        var interview = (await client.CreatePositionAsync("Interviewing job"))["id"]!.GetValue<string>();
        await StageAsync(client, interview, "interviewing");
        await client.CreatePositionAsync("Saved, no resume yet");
        var tailored = (await client.CreatePositionAsync("Saved and tailored"))["id"]!.GetValue<string>();
        var proposal = await (await client.PostAsync($"{Positions}/{tailored}/tailoring", null)).ReadJsonAsync();
        await client.PostAsJsonAsync($"{Positions}/{tailored}/tailoring/{proposal["id"]}/apply", new { accepted = new[] { proposal["changes"]![0]!["id"]!.GetValue<string>() } });

        // A follow-up due today, one not yet due, and an email job (the tailored one) with no reply written.
        var contact = (await (await client.PostAsJsonAsync("/api/v1/network/contacts", new { name = "Priya Shah" })).ReadJsonAsync())["id"]!.GetValue<string>();
        await client.PostAsJsonAsync($"/api/v1/network/contacts/{contact}/reminders", new { dueAt = DateTime.UtcNow.AddMinutes(30), note = "today" });
        await client.PostAsJsonAsync($"/api/v1/network/contacts/{contact}/reminders", new { dueAt = DateTime.UtcNow.AddDays(3), note = "later" });
        var me = await factory.WithDbAsync(db => db.Positions.Where(p => p.Id == Guid.Parse(tailored)).Select(p => p.UserId).SingleAsync());
        await factory.WithDbAsync(async db =>
        {
            db.Set<JobLead>().Add(new JobLead { Id = Guid.CreateVersion7(), UserId = me, Source = "forward", MessageKey = Guid.NewGuid().ToString("N"), FromName = "Dana", FromAddress = "dana@x.example", Subject = "Role", Title = "Role", Description = "d", Method = "rules", Status = LeadStatus.Added, PositionId = Guid.Parse(tailored), ReceivedAt = DateTime.UtcNow, CreatedAt = DateTime.UtcNow });
            db.Set<JobLead>().Add(new JobLead { Id = Guid.CreateVersion7(), UserId = me, Source = "forward", MessageKey = Guid.NewGuid().ToString("N"), FromName = "Lee", FromAddress = "lee@x.example", Subject = "New role", Title = "New role", Description = "d", Method = "rules", Status = LeadStatus.New, ReceivedAt = DateTime.UtcNow, CreatedAt = DateTime.UtcNow });
            return await db.SaveChangesAsync();
        });

        var today = await (await client.GetAsync(Today(DateTime.UtcNow.AddHours(1)))).ReadJsonAsync();
        var needs = today["needsYou"]!;
        Assert.Equal((1, 1, 1, 1, 4), (needs["interviews"]!.GetValue<int>(), needs["followUps"]!.GetValue<int>(), needs["toTailor"]!.GetValue<int>(), needs["repliesToWrite"]!.GetValue<int>(), needs["total"]!.GetValue<int>()));
        Assert.Equal((0, 1, 1), (today["newJobs"]!["listings"]!.GetValue<int>(), today["newJobs"]!["emails"]!.GetValue<int>(), today["newJobs"]!["total"]!.GetValue<int>()));

        // A reply written, a reminder done, the interview over: they stop counting.
        await client.PostAsJsonAsync($"{Positions}/{tailored}/reply", new { recruiterEmail = "" });
        await StageAsync(client, interview, "closed");
        var after = (await (await client.GetAsync(Today(DateTime.UtcNow.AddHours(1)))).ReadJsonAsync())["needsYou"]!;
        Assert.Equal((0, 0, 1, 1), (after["interviews"]!.GetValue<int>(), after["repliesToWrite"]!.GetValue<int>(), after["toTailor"]!.GetValue<int>(), after["followUps"]!.GetValue<int>()));
    }

    [Fact]
    public async Task Today_is_for_accounts_only_and_each_person_sees_their_own_numbers()
    {
        var a = await factory.NewUserClientAsync();
        var b = await factory.NewUserClientAsync();
        await StageAsync(a, (await a.CreatePositionAsync())["id"]!.GetValue<string>(), "interviewing");
        Assert.Equal(1, (await (await a.GetAsync("/api/v1/today")).ReadJsonAsync())["needsYou"]!["interviews"]!.GetValue<int>());
        Assert.Equal(0, (await (await b.GetAsync("/api/v1/today")).ReadJsonAsync())["needsYou"]!["interviews"]!.GetValue<int>());
    }
}
