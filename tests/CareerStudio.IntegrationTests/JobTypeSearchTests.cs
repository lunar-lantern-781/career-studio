using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Jobs.ExternalServices;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.IntegrationTests;

/// <summary>The kind of job being looked for (Sprint 03, story 7): the profile's choice, the search's parameter, the kept results and the employers' boards.</summary>
public class JobTypeSearchTests(JobInventoryFactory factory) : IClassFixture<JobInventoryFactory>
{
    private const string Url = "/api/v1/job-search";
    private static async Task<JsonObject> SearchAsync(HttpClient client, string query) => await (await client.GetAsync($"{Url}?{query}")).ReadJsonAsync();

    private static JobListing Listing(string id, string type) =>
        new(id, "Backend Engineer " + id, "Fabrikam", "Chicago, IL, US", false, new DateTime(2026, 12, 1, 15, 0, 0, DateTimeKind.Utc), "LinkedIn", $"https://jobs.example/apply/{id}", "Build services in C#.", type == "" ? null : type, null);

    private async Task SetJobTypeAsync(HttpClient client, string? type)
    {
        var etag = (await client.GetAsync("/api/v1/profile")).ETagOf();
        var saved = await client.SendJsonAsync(HttpMethod.Put, "/api/v1/profile", new { skills = Array.Empty<object>(), jobType = type }, etag);
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
    }

    [Fact]
    public async Task The_profile_keeps_the_kind_of_job_looked_for_and_refuses_an_unknown_one()
    {
        var client = await factory.NewUserClientAsync();
        Assert.Equal("all", (await (await client.GetAsync("/api/v1/profile")).ReadJsonAsync())["jobType"]!.GetValue<string>());

        await SetJobTypeAsync(client, "Contract");
        Assert.Equal("contract", (await (await client.GetAsync("/api/v1/profile")).ReadJsonAsync())["jobType"]!.GetValue<string>());
        Assert.Equal("contract", (await (await client.GetAsync($"{Url}/defaults")).ReadJsonAsync())["jobType"]!.GetValue<string>());

        // Not sending it leaves it alone (an older client); an unknown one is refused with the field named.
        var etag = (await client.GetAsync("/api/v1/profile")).ETagOf();
        Assert.Equal("contract", (await (await client.SendJsonAsync(HttpMethod.Put, "/api/v1/profile", new { skills = Array.Empty<object>() }, etag)).ReadJsonAsync())["jobType"]!.GetValue<string>());
        var bad = await client.SendJsonAsync(HttpMethod.Put, "/api/v1/profile", new { skills = Array.Empty<object>(), jobType = "temporary" }, (await client.GetAsync("/api/v1/profile")).ETagOf());
        await bad.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        Assert.NotNull((await bad.ReadJsonAsync())["errors"]!["jobType"]);
    }

    [Fact]
    public async Task The_kind_is_sent_to_the_listings_service_defaults_to_the_profile_and_is_part_of_what_is_kept()
    {
        factory.Jobs.Fail = false;
        factory.Jobs.Listings = null;
        var client = await factory.NewUserClientAsync();

        // No kind, no preference: exactly as before.
        await SearchAsync(client, "keywords=Platform%20Engineer");
        Assert.Null(factory.Jobs.Asked.Last().Type);
        Assert.Equal(new JobQuery("Platform Engineer", null, false, "all"), factory.Jobs.Asked.Last());

        var asked = factory.Jobs.Count;
        var full = await SearchAsync(client, "keywords=Platform%20Engineer&type=fulltime");
        Assert.Equal("fulltime", factory.Jobs.Asked.Last().Type);
        Assert.Equal(asked + 1, factory.Jobs.Count); // not answered from the mixed result kept for the same words
        Assert.Equal("fulltime", full["type"]!.GetValue<string>());
        await SearchAsync(client, "keywords=platform%20engineer&type=FullTime");
        Assert.Equal(asked + 1, factory.Jobs.Count); // the same kind is kept
        await SearchAsync(client, "keywords=Platform%20Engineer&type=contract");
        Assert.Equal(("contract", asked + 2), (factory.Jobs.Asked.Last().Type, factory.Jobs.Count));
        await SearchAsync(client, "keywords=Platform%20Engineer&type=all"); // all is the same as no kind: the first result is reused
        Assert.Equal(asked + 2, factory.Jobs.Count);

        // The profile's choice is the default; asking for all, or another kind, overrides it.
        await SetJobTypeAsync(client, "parttime");
        await SearchAsync(client, "keywords=Data%20Engineer");
        Assert.Equal("parttime", factory.Jobs.Asked.Last().Type);
        await SearchAsync(client, "keywords=Data%20Engineer&type=all");
        Assert.Null(factory.Jobs.Asked.Last().Type);
        await SearchAsync(client, "keywords=Data%20Engineer&type=internship");
        Assert.Equal("internship", factory.Jobs.Asked.Last().Type);

        await (await client.GetAsync($"{Url}?keywords=Data%20Engineer&type=temporary")).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
    }

    [Fact]
    public async Task A_page_says_how_many_listings_fall_under_each_kind_and_unstated_ones_are_under_all_only()
    {
        factory.Jobs.Fail = false;
        factory.Jobs.Listings = [Listing("a", "FULLTIME"), Listing("b", "CONTRACTOR"), Listing("c", "FULLTIME"), Listing("d", "TEMPORARY"), Listing("e", ""), Listing("f", "INTERN"), Listing("g", "PARTTIME")];
        try
        {
            var client = await factory.NewUserClientAsync();
            var counts = (await SearchAsync(client, "keywords=Counted%20Engineer"))["typeCounts"]!;
            Assert.Equal((7, 2, 1, 1, 1), (counts["all"]!.GetValue<int>(), counts["fulltime"]!.GetValue<int>(), counts["contract"]!.GetValue<int>(), counts["parttime"]!.GetValue<int>(), counts["internship"]!.GetValue<int>()));
        }
        finally { factory.Jobs.Listings = null; }
    }

    [Fact]
    public async Task Employers_own_jobs_are_filtered_by_the_type_they_state()
    {
        factory.Jobs.Fail = false;
        factory.Jobs.Listings = [];
        var employerId = Guid.CreateVersion7();
        await factory.WithDbAsync(async db =>
        {
            var now = DateTime.UtcNow;
            db.Set<Employer>().Add(new Employer { Id = employerId, Name = "Typed Co", Ats = "greenhouse", BoardId = "typed-co", Enabled = true, CreatedAt = now });
            foreach (var (title, type) in new[] { ("Typist Alpha", "Full time"), ("Typist Beta", "Contract"), ("Typist Gamma", "Part-time"), ("Typist Delta", "Internship"), ("Typist Epsilon", null), ("Typist Zeta", "Temporary") })
                db.Set<InventoryJob>().Add(new InventoryJob
                {
                    Id = Guid.CreateVersion7(), EmployerId = employerId, ProviderJobId = title, Title = title, Company = "Typed Co", Description = "Type things.", ApplyUrl = $"https://typed.example/{title}",
                    EmploymentType = type, FirstSeenAt = now, LastSeenAt = now, PostedAt = now, Active = true, Remote = false, CanonicalKey = title,
                });
            return await db.SaveChangesAsync();
        });
        var client = await factory.NewUserClientAsync();
        async Task<string[]> TitlesAsync(string query) => (await SearchAsync(client, "keywords=Typist" + query))["items"]!.AsArray().Select(j => j!["title"]!.GetValue<string>()).Order().ToArray();

        Assert.Equal(6, (await TitlesAsync("")).Length); // no kind: all of them, whatever they state
        Assert.Equal(6, (await TitlesAsync("&type=all")).Length);
        Assert.Equal(["Typist Alpha"], await TitlesAsync("&type=fulltime"));
        Assert.Equal(["Typist Beta"], await TitlesAsync("&type=contract"));
        Assert.Equal(["Typist Gamma"], await TitlesAsync("&type=parttime"));
        Assert.Equal(["Typist Delta"], await TitlesAsync("&type=internship"));
        // Counts, from what each states; the unstated and the temporary show under all only.
        var counts = (await SearchAsync(client, "keywords=Typist"))["typeCounts"]!;
        Assert.Equal((6, 1, 1, 1, 1), (counts["all"]!.GetValue<int>(), counts["fulltime"]!.GetValue<int>(), counts["contract"]!.GetValue<int>(), counts["parttime"]!.GetValue<int>(), counts["internship"]!.GetValue<int>()));
        factory.Jobs.Listings = null;
    }
}
