using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using CareerStudio.Modules.Inbox.DataObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Jobs.ExternalServices;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.IntegrationTests;

internal static class SimilarHelpers
{
    public static async Task<JsonObject> SimilarAsync(HttpClient client, string path)
    {
        var response = await client.GetAsync(path);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return await response.ReadJsonAsync();
    }

    public static string State(JsonObject answer) => answer["state"]!.GetValue<string>();
    public static List<string> Titles(JsonObject answer) => [.. answer["items"]!.AsArray().Select(i => i!["title"]!.GetValue<string>()).Order()];
    public static string Id(Guid job) => $"cs-{job:N}";
    public static Guid UserOf(HttpClient client) => Guid.Parse(client.DefaultRequestHeaders.GetValues(ApiFactory.UserHeader).First());

    /// <summary>A job the person keeps, with everything personal on it that must never leave: contact details, notes, the recruiter's email.</summary>
    public static async Task<Guid> KeptJobAsync(ApiFactory factory, Guid user, string title, string? company, bool fromEmail)
    {
        var id = Guid.CreateVersion7();
        await factory.WithDbAsync(async db =>
        {
            var now = new DateTime(2026, 12, 27, 12, 0, 0, DateTimeKind.Utc);
            db.Positions.Add(new Position
            {
                Id = id, UserId = user, Title = title, ClientName = company, CreatedAt = now, UpdatedAt = now,
                Description = "Call Jane Roe on 555-0100 or write to jane.roe@recruiter.test about this role.",
                Notes = "my secret notes about the salary I want", RecruiterEmail = "From: Jane Roe <jane.roe@recruiter.test>\nHi, call me on 555-0100.",
            });
            if (fromEmail)
                db.Set<JobLead>().Add(new JobLead
                {
                    Id = Guid.CreateVersion7(), UserId = user, Source = "forward", MessageKey = Guid.NewGuid().ToString("N"), FromName = "Jane Roe", FromAddress = "jane.roe@recruiter.test",
                    Subject = "A role", ReceivedAt = now, Title = title, Company = company, Description = "Call 555-0100", Status = LeadStatus.Added, PositionId = id,
                });
            await db.SaveChangesAsync();
            return 0;
        });
        return id;
    }
}

/// <summary>Jobs like this one (ADR 0056): up to six open jobs like a listing or a kept job, at no cost for an employer's job.</summary>
public class JobSimilarTests(JobSemanticFactory factory) : IClassFixture<JobSemanticFactory>
{
    private async Task<HttpClient> StartAsync()
    {
        factory.Embedder.Reset();
        factory.Jobs.Fail = false;
        factory.Jobs.IsConfigured = true;
        factory.Jobs.Listings = [];
        return await factory.NewUserClientAsync();
    }

    [Fact]
    public async Task An_employers_job_gets_up_to_six_like_it_from_its_stored_numbers_without_asking_the_service_and_never_itself_a_duplicate_or_one_that_cannot_be_shown()
    {
        var client = await StartAsync();
        var employer = await Seed.EmployerAsync(factory, "Similar One");
        var off = await Seed.EmployerAsync(factory, "Similar One Off", enabled: false);
        var self = await Seed.JobAsync(factory, employer, "Sommelier Lead", "s1-self");
        for (var i = 0; i < 9; i++) await Seed.JobAsync(factory, employer, $"Vintner {(char)('A' + i)}", $"s1-near-{i}");
        await Seed.JobAsync(factory, employer, "Vintner A", "s1-dup", location: "Dallas, TX");      // the same employer and title, in another town
        await Seed.JobAsync(factory, off, "Vintner Off", "s1-off");
        await Seed.JobAsync(factory, employer, "Vintner Closed", "s1-closed", active: false);
        await Seed.JobAsync(factory, employer, "Vintner Abroad", "s1-abroad", country: "GB");
        await Seed.JobAsync(factory, employer, "Welder Unrelated", "s1-far");
        await Seed.FillAsync(factory, 100);
        factory.Embedder.Reset();

        var answer = await SimilarHelpers.SimilarAsync(client, $"/api/v1/job-search/listings/{SimilarHelpers.Id(self)}/similar");
        Assert.Equal("found", SimilarHelpers.State(answer));
        var items = answer["items"]!.AsArray();
        Assert.Equal(6, items.Count);
        Assert.All(items, i => Assert.StartsWith("cs-", i!["id"]!.GetValue<string>()));
        var titles = SimilarHelpers.Titles(answer);
        Assert.All(titles, t => Assert.StartsWith("Vintner ", t));
        Assert.DoesNotContain("Vintner Off", titles);
        Assert.DoesNotContain("Vintner Closed", titles);
        Assert.DoesNotContain("Vintner Abroad", titles);
        Assert.DoesNotContain(SimilarHelpers.Id(self), items.Select(i => i!["id"]!.GetValue<string>()));
        Assert.Equal(titles.Distinct().Count(), titles.Count);
        // Nothing was sent: the numbers were already held.
        Assert.Equal(0, factory.Embedder.Calls);
        // The id opens the existing listing page's own lookup.
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync($"/api/v1/job-search/listings/{items[0]!["id"]!.GetValue<string>()}/open", null)).StatusCode);
    }

    [Fact]
    public async Task A_job_marked_not_for_me_is_not_offered_and_a_job_with_nothing_close_says_so()
    {
        var client = await StartAsync();
        var employer = await Seed.EmployerAsync(factory, "Similar Two");
        var self = await Seed.JobAsync(factory, employer, "Gaffer Master", "s2-self");
        var near = await Seed.JobAsync(factory, employer, "Gaffer Lampman", "s2-near");
        await Seed.FillAsync(factory, 100);
        var path = $"/api/v1/job-search/listings/{SimilarHelpers.Id(self)}/similar";
        Assert.Equal(["Gaffer Lampman"], SimilarHelpers.Titles(await SimilarHelpers.SimilarAsync(client, path)));

        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync($"/api/v1/job-search/listings/{SimilarHelpers.Id(near)}/dismiss", null)).StatusCode);
        var none = await SimilarHelpers.SimilarAsync(client, path);
        Assert.Equal(("none", 0), (SimilarHelpers.State(none), none["items"]!.AsArray().Count));
        // Another person's mark is theirs alone.
        var other = await factory.NewUserClientAsync();
        Assert.Equal("found", SimilarHelpers.State(await SimilarHelpers.SimilarAsync(other, path)));
    }

    [Fact]
    public async Task A_listing_from_elsewhere_is_sent_once_its_public_text_only_and_never_again_for_the_same_or_another_person()
    {
        var client = await StartAsync();
        var employer = await Seed.EmployerAsync(factory, "Similar Three");
        await Seed.JobAsync(factory, employer, "Barrelwright Three", "s3-near");
        await Seed.FillAsync(factory, 100);
        factory.Jobs.Listings = [new JobListing("elsewhere-3", "Cooper Three", "Fabrikam", "Chicago, IL", false, new DateTime(2026, 12, 20, 0, 0, 0, DateTimeKind.Utc), "LinkedIn", "https://jobs.example/3", "Repairs casks for the cellar.", "FULLTIME", null)];
        await Seed.SearchAsync(client, "keywords=Cooper%20Three");
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync("/api/v1/job-search/listings/elsewhere-3/open", null)).StatusCode);
        factory.Embedder.Reset();

        var answer = await SimilarHelpers.SimilarAsync(client, "/api/v1/job-search/listings/elsewhere-3/similar");
        Assert.Equal("found", SimilarHelpers.State(answer));
        Assert.Equal(["Barrelwright Three"], SimilarHelpers.Titles(answer));
        Assert.Equal(1, factory.Embedder.Calls);
        Assert.Equal(2, factory.Embedder.Sent.Count);
        Assert.Contains(factory.Embedder.Sent, t => t.Contains("Repairs casks for the cellar.", StringComparison.Ordinal));
        Assert.True(await factory.WithDbAsync(db => db.Set<ListingEmbedding>().AnyAsync(e => e.ListingId == "elsewhere-3")));

        // Again, and by someone else who opened the same listing: nothing more is sent.
        await SimilarHelpers.SimilarAsync(client, "/api/v1/job-search/listings/elsewhere-3/similar");
        var other = await factory.NewUserClientAsync();
        await Seed.SearchAsync(other, "keywords=Cooper%20Three");
        await other.PostAsync("/api/v1/job-search/listings/elsewhere-3/open", null);
        Assert.Equal("found", SimilarHelpers.State(await SimilarHelpers.SimilarAsync(other, "/api/v1/job-search/listings/elsewhere-3/similar")));
        Assert.Equal(1, factory.Embedder.Calls);
    }

    [Fact]
    public async Task A_job_added_from_an_email_or_typed_sends_nothing_of_its_text_only_its_title_or_an_employers_job_of_the_same_title()
    {
        var client = await StartAsync();
        var user = SimilarHelpers.UserOf(client);
        var employer = await Seed.EmployerAsync(factory, "Similar Four");
        await Seed.JobAsync(factory, employer, "Candlemaker Four", "s4-near");
        await Seed.JobAsync(factory, employer, "Chandler Cellar", "s4-same", company: "Acme Winery");
        await Seed.FillAsync(factory, 100);

        // From an email, with the recruiter's details in its text, the notes and the email itself: only the title is sent.
        var email = await SimilarHelpers.KeptJobAsync(factory, user, "Chandler Email Role", "Zed Corp", fromEmail: true);
        factory.Embedder.Reset();
        var fromEmail = await SimilarHelpers.SimilarAsync(client, $"/api/v1/positions/{email}/similar");
        Assert.Equal("found", SimilarHelpers.State(fromEmail));
        Assert.Equal(["chandler email role"], factory.Embedder.Sent);
        // Typed by the person: the same rule.
        var typed = await SimilarHelpers.KeptJobAsync(factory, user, "Chandler Typed Role", "Zed Corp", fromEmail: false);
        factory.Embedder.Reset();
        Assert.Equal("found", SimilarHelpers.State(await SimilarHelpers.SimilarAsync(client, $"/api/v1/positions/{typed}/similar")));
        Assert.Equal(["chandler typed role"], factory.Embedder.Sent);
        foreach (var text in factory.Embedder.Sent) foreach (var secret in new[] { "555", "jane", "secret", "recruiter", "Call" }) Assert.DoesNotContain(secret, text, StringComparison.OrdinalIgnoreCase);

        // When an employer lists a job with that title at that employer, its stored numbers stand in: nothing is sent at all.
        var match = await SimilarHelpers.KeptJobAsync(factory, user, "Chandler Cellar", "Acme Winery", fromEmail: true);
        factory.Embedder.Reset();
        var viaEmployer = await SimilarHelpers.SimilarAsync(client, $"/api/v1/positions/{match}/similar");
        Assert.Equal(0, factory.Embedder.Calls);
        Assert.Equal("found", SimilarHelpers.State(viaEmployer));
        Assert.DoesNotContain("Chandler Cellar", SimilarHelpers.Titles(viaEmployer));
    }

    [Fact]
    public async Task A_title_that_holds_an_address_a_number_a_link_or_a_name_has_those_taken_out_before_it_is_sent_and_a_title_of_nothing_else_sends_nothing()
    {
        var client = await StartAsync();
        var user = SimilarHelpers.UserOf(client);
        var employer = await Seed.EmployerAsync(factory, "Similar Seven");
        await Seed.JobAsync(factory, employer, "Candlemaker Seven", "s7-near");
        await Seed.FillAsync(factory, 100);
        var dirty = await SimilarHelpers.KeptJobAsync(factory, user, "Chandler Typed Role - ask Dana Example dana.recruiter@fabrikam.example 555-0142 https://x.example/a @dana", "Zed Corp", fromEmail: false);
        factory.Embedder.Reset();
        await SimilarHelpers.SimilarAsync(client, $"/api/v1/positions/{dirty}/similar");
        Assert.Equal(["chandler typed role - ask dana example"], factory.Embedder.Sent);
        var bare = await SimilarHelpers.KeptJobAsync(factory, user, "dana.recruiter@fabrikam.example 555-0142", "Zed Corp", fromEmail: true);
        factory.Embedder.Reset();
        var answer = await SimilarHelpers.SimilarAsync(client, $"/api/v1/positions/{bare}/similar");
        Assert.Equal("unavailable", SimilarHelpers.State(answer));
        Assert.Equal(0, factory.Embedder.Calls);
    }

    [Fact]
    public async Task The_same_listing_asked_for_at_the_same_moment_by_many_is_sent_once()
    {
        var client = await StartAsync();
        factory.Jobs.Listings = [new JobListing("elsewhere-par", "Chandler Parallel", "Fabrikam", null, false, null, "LinkedIn", "https://jobs.example/p", "Makes candles.", null, null)];
        await Seed.SearchAsync(client, "keywords=Chandler%20Parallel");
        await client.PostAsync("/api/v1/job-search/listings/elsewhere-par/open", null);
        factory.Embedder.Reset();
        factory.Embedder.Delay = TimeSpan.FromMilliseconds(400);
        try
        {
            await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => client.GetAsync("/api/v1/job-search/listings/elsewhere-par/similar")));
            Assert.Equal(1, factory.Embedder.Calls);
        }
        finally { factory.Embedder.Reset(); }
    }

    [Fact]
    public async Task Someone_elses_job_or_an_unknown_listing_is_not_found_and_a_visitor_is_asked_to_make_an_account()
    {
        var mine = await StartAsync();
        var theirs = await factory.NewUserClientAsync();
        var job = await SimilarHelpers.KeptJobAsync(factory, SimilarHelpers.UserOf(mine), "Falconer Private", null, fromEmail: false);
        Assert.Equal(HttpStatusCode.OK, (await mine.GetAsync($"/api/v1/positions/{job}/similar")).StatusCode);
        factory.Embedder.Reset();
        await (await theirs.GetAsync($"/api/v1/positions/{job}/similar")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        await (await mine.GetAsync($"/api/v1/positions/{Guid.NewGuid()}/similar")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        // A listing that is not an employer's job and that this person never opened is not theirs to ask about.
        await (await mine.GetAsync("/api/v1/job-search/listings/elsewhere-unknown/similar")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        Assert.Equal(0, factory.Embedder.Calls);
    }

    [Fact]
    public async Task With_no_key_or_a_slow_service_a_job_from_elsewhere_is_not_available_while_an_employers_job_still_answers()
    {
        var client = await StartAsync();
        var employer = await Seed.EmployerAsync(factory, "Similar Five");
        var self = await Seed.JobAsync(factory, employer, "Falconer Five", "s5-self");
        await Seed.JobAsync(factory, employer, "Falconer Sixth", "s5-near");
        await Seed.FillAsync(factory, 100);
        factory.Jobs.Listings = [new JobListing("elsewhere-5", "Falconer Elsewhere", "Fabrikam", null, false, null, "LinkedIn", "https://jobs.example/5", "Trains birds.", null, null)];
        await Seed.SearchAsync(client, "keywords=Falconer%20Elsewhere");
        await client.PostAsync("/api/v1/job-search/listings/elsewhere-5/open", null);
        factory.Embedder.Reset();

        factory.Embedder.IsConfigured = false;
        var none = await SimilarHelpers.SimilarAsync(client, "/api/v1/job-search/listings/elsewhere-5/similar");
        Assert.Equal(("unavailable", 0), (SimilarHelpers.State(none), none["items"]!.AsArray().Count));
        Assert.Equal("found", SimilarHelpers.State(await SimilarHelpers.SimilarAsync(client, $"/api/v1/job-search/listings/{SimilarHelpers.Id(self)}/similar")));

        factory.Embedder.Reset();
        factory.Embedder.Delay = TimeSpan.FromSeconds(10);
        var started = System.Diagnostics.Stopwatch.StartNew();
        Assert.Equal("unavailable", SimilarHelpers.State(await SimilarHelpers.SimilarAsync(client, "/api/v1/job-search/listings/elsewhere-5/similar")));
        Assert.True(started.Elapsed < TimeSpan.FromSeconds(5), $"It waited {started.Elapsed}.");

        factory.Embedder.Reset();
        factory.Embedder.Fail = true;
        Assert.Equal("unavailable", SimilarHelpers.State(await SimilarHelpers.SimilarAsync(client, "/api/v1/job-search/listings/elsewhere-5/similar")));
        factory.Embedder.Reset();
    }
}

public class JobSimilarLimitTests(JobSemanticCappedFactory factory) : IClassFixture<JobSemanticCappedFactory>
{
    [Fact]
    public async Task At_the_monthly_cap_a_job_from_elsewhere_is_not_available_and_not_sent_while_an_employers_job_costs_nothing()
    {
        factory.Embedder.Reset();
        factory.Jobs.Listings = [];
        var client = await factory.NewUserClientAsync();
        var employer = await Seed.EmployerAsync(factory, "Limit Three");
        var self = await Seed.JobAsync(factory, employer, "Falconer Cap", "c3-self");
        await Seed.JobAsync(factory, employer, "Falconer Capped", "c3-near");
        await Seed.FillAsync(factory, 100);
        factory.Jobs.Listings = [new JobListing("elsewhere-cap", "Falconer Outside", "Fabrikam", null, false, null, "LinkedIn", "https://jobs.example/c", "Trains birds.", null, null)];
        await Seed.SearchAsync(client, "keywords=Falconer%20Outside");
        await client.PostAsync("/api/v1/job-search/listings/elsewhere-cap/open", null);
        await factory.WithDbAsync(async db =>
        {
            await db.Set<JobEmbeddingUse>().Where(u => u.Period == "2026-12").ExecuteDeleteAsync();
            db.Set<JobEmbeddingUse>().Add(new JobEmbeddingUse { Period = "2026-12", Tokens = 999 });
            await db.SaveChangesAsync();
            return 0;
        });
        factory.Embedder.Reset();

        Assert.Equal("unavailable", SimilarHelpers.State(await SimilarHelpers.SimilarAsync(client, "/api/v1/job-search/listings/elsewhere-cap/similar")));
        Assert.Equal("found", SimilarHelpers.State(await SimilarHelpers.SimilarAsync(client, $"/api/v1/job-search/listings/{SimilarHelpers.Id(self)}/similar")));
        Assert.Equal(0, factory.Embedder.Calls);
        Assert.Equal(999, await Seed.UsedAsync(factory, "2026-12"));
    }
}
