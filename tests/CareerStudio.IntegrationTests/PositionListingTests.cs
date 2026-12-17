using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace CareerStudio.IntegrationTests;

/// <summary>"Tailor for this listing" in one call (Sprint 03, story 1).</summary>
public class PositionListingTests(AiEnabledFactory factory) : IClassFixture<AiEnabledFactory>
{
    private const string Url = PositionHelpers.Url + "/from-listing";

    private static object Listing(string applyUrl = "https://boards.example.com/jobs/123") => new
    {
        title = "Senior Backend Engineer", clientName = "Contoso Bank", description = PositionHelpers.Description,
        applyUrl, source = "Greenhouse",
    };

    [Fact]
    public async Task One_call_makes_the_job_and_the_proposal_and_the_same_listing_twice_is_one_job()
    {
        factory.Model.Fail = false;
        factory.Model.Answer = "{\"changes\":[]}";
        var client = await factory.NewUserClientAsync();
        await client.SetBaseResumeAsync();

        var first = await (await client.PostAsJsonAsync(Url, Listing())).ReadJsonAsync();
        Assert.True(first["created"]!.GetValue<bool>());
        Assert.Null(first["tailoringError"]);
        Assert.Equal("proposed", first["tailoring"]!["status"]!.GetValue<string>());
        var positionId = first["positionId"]!.GetValue<string>();
        Assert.Equal(("https://boards.example.com/jobs/123", "Greenhouse"), (first["position"]!["applyUrl"]!.GetValue<string>(), first["position"]!["source"]!.GetValue<string>()));

        var calls = factory.Model.ToolsOffered.Count;
        var again = await (await client.PostAsJsonAsync(Url, Listing())).ReadJsonAsync();
        Assert.False(again["created"]!.GetValue<bool>());
        Assert.Equal(positionId, again["positionId"]!.GetValue<string>());
        Assert.Equal(first["tailoring"]!["id"]!.GetValue<string>(), again["tailoring"]!["id"]!.GetValue<string>()); // the waiting proposal, not a new one
        Assert.Equal(calls, factory.Model.ToolsOffered.Count);
        Assert.Single((await (await client.GetAsync(PositionHelpers.Url)).ReadJsonAsync())["items"]!.AsArray());

        // Another listing is another job; another person's listing is theirs.
        Assert.NotEqual(positionId, (await (await client.PostAsJsonAsync(Url, Listing("https://boards.example.com/jobs/456"))).ReadJsonAsync())["positionId"]!.GetValue<string>());
        var other = await factory.NewUserClientAsync();
        await other.SetBaseResumeAsync();
        Assert.True((await (await other.PostAsJsonAsync(Url, Listing())).ReadJsonAsync())["created"]!.GetValue<bool>());
    }

    [Fact]
    public async Task The_job_is_kept_when_the_proposal_cannot_be_made_and_the_answer_says_why()
    {
        var client = await factory.NewUserClientAsync(); // no base resume yet

        var result = await (await client.PostAsJsonAsync(Url, Listing("https://boards.example.com/jobs/777"))).ReadJsonAsync();

        Assert.True(result["created"]!.GetValue<bool>());
        Assert.Null(result["tailoring"]);
        Assert.Equal("base_resume_missing", result["tailoringError"]!["code"]!.GetValue<string>());
        Assert.Contains("upload your resume", result["tailoringError"]!["message"]!.GetValue<string>());
        var kept = await client.GetAsync($"{PositionHelpers.Url}/{result["positionId"]!.GetValue<string>()}");
        Assert.Equal(HttpStatusCode.OK, kept.StatusCode); // the job is not lost

        // Later, with a resume, the same listing finds the job and proposes.
        await client.SetBaseResumeAsync();
        var later = await (await client.PostAsJsonAsync(Url, Listing("https://boards.example.com/jobs/777"))).ReadJsonAsync();
        Assert.False(later["created"]!.GetValue<bool>());
        Assert.Equal(result["positionId"]!.GetValue<string>(), later["positionId"]!.GetValue<string>());
        Assert.Equal("proposed", later["tailoring"]!["status"]!.GetValue<string>());
    }

    [Fact]
    public async Task A_listing_needs_the_details_a_job_needs_and_an_ordinary_web_address()
    {
        var client = await factory.NewUserClientAsync();
        await (await client.PostAsJsonAsync(Url, new { title = "", description = "x" })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        await (await client.PostAsJsonAsync(Url, Listing("javascript:alert(1)"))).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        Assert.Empty((await (await client.GetAsync(PositionHelpers.Url)).ReadJsonAsync())["items"]!.AsArray());
    }

    [Fact]
    public async Task A_double_click_or_two_tabs_make_one_job_and_one_proposal()
    {
        factory.Model.Fail = false;
        factory.Model.Answer = "{\"changes\":[]}";
        var client = await factory.NewUserClientAsync();
        await client.SetBaseResumeAsync();

        var responses = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => client.PostAsJsonAsync(Url, Listing("https://boards.example.com/jobs/race"))));

        var bodies = new List<JsonObject>();
        foreach (var r in responses)
        {
            Assert.Equal(HttpStatusCode.OK, r.StatusCode);
            bodies.Add(await r.ReadJsonAsync());
        }
        Assert.Single(bodies.Select(b => b["positionId"]!.GetValue<string>()).Distinct());
        Assert.Equal(1, bodies.Count(b => b["created"]!.GetValue<bool>()));
        Assert.Single(bodies.Select(b => b["tailoring"]!["id"]!.GetValue<string>()).Distinct()); // one proposal, shared
        Assert.Single((await (await client.GetAsync(PositionHelpers.Url)).ReadJsonAsync())["items"]!.AsArray());
    }

    [Fact]
    public async Task A_job_that_already_has_a_tailoring_gets_it_back_and_no_new_proposal_or_ai_run_is_started()
    {
        factory.Model.Fail = false;
        factory.Model.Answer = "{\"changes\":[]}";
        var client = await factory.NewUserClientAsync();
        await client.SetBaseResumeAsync();
        var first = await (await client.PostAsJsonAsync(Url, Listing("https://boards.example.com/jobs/applied"))).ReadJsonAsync();
        var (positionId, tailoringId) = (first["positionId"]!.GetValue<string>(), first["tailoring"]!["id"]!.GetValue<string>());
        var change = first["tailoring"]!["changes"]!.AsArray().First()!["id"]!.GetValue<string>();
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync($"{PositionHelpers.Url}/{positionId}/tailoring/{tailoringId}/apply", new { accepted = new[] { change } })).StatusCode);
        var calls = factory.Model.ToolsOffered.Count;

        var again = await (await client.PostAsJsonAsync(Url, Listing("https://boards.example.com/jobs/applied"))).ReadJsonAsync();

        Assert.False(again["created"]!.GetValue<bool>());
        Assert.Equal((tailoringId, "applied"), (again["tailoring"]!["id"]!.GetValue<string>(), again["tailoring"]!["status"]!.GetValue<string>()));
        Assert.Equal(calls, factory.Model.ToolsOffered.Count);
        Assert.Equal(tailoringId, (await (await client.GetAsync($"{PositionHelpers.Url}/{positionId}/tailoring")).ReadJsonAsync())["tailoring"]!["id"]!.GetValue<string>());
    }

    [Theory]
    [InlineData("https://u:p@evil.example/jobs/1")]
    [InlineData("https://jobs.trusted.com@evil.example/jobs/1")]
    [InlineData("http://127.0.0.1/jobs/1")]
    [InlineData("ftp://boards.example.com/jobs/1")]
    public async Task An_apply_address_with_a_user_name_an_ip_address_or_another_scheme_is_refused_on_every_way_in(string address)
    {
        var client = await factory.NewUserClientAsync();
        await (await client.PostAsJsonAsync(Url, Listing(address))).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        await (await client.PostAsJsonAsync(PositionHelpers.Url, Listing(address))).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        Assert.Empty((await (await client.GetAsync(PositionHelpers.Url)).ReadJsonAsync())["items"]!.AsArray()); // nothing was kept
    }

    [Fact]
    public async Task The_same_posting_written_two_ways_is_one_job_and_is_kept_in_its_plain_form()
    {
        factory.Model.Fail = false;
        factory.Model.Answer = "{\"changes\":[]}";
        var client = await factory.NewUserClientAsync();
        await client.SetBaseResumeAsync();

        var first = await (await client.PostAsJsonAsync(Url, Listing("HTTPS://Boards.Example.com/jobs/same"))).ReadJsonAsync();
        var second = await (await client.PostAsJsonAsync(Url, Listing("https://boards.example.com/jobs/same"))).ReadJsonAsync();

        Assert.Equal("https://boards.example.com/jobs/same", first["position"]!["applyUrl"]!.GetValue<string>());
        Assert.Equal((first["positionId"]!.GetValue<string>(), false), (second["positionId"]!.GetValue<string>(), second["created"]!.GetValue<bool>()));
    }
}
