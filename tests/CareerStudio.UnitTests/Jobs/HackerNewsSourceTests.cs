using System.Net;
using System.Text.Json;
using CareerStudio.Modules.Jobs.ExternalServices;
using Microsoft.Extensions.Options;

namespace CareerStudio.UnitTests.Jobs;

/// <summary>The "Ask HN: Who is hiring?" connector and parser (ADR 0055). Fictional companies; the network is never called.</summary>
public class HackerNewsSourceTests
{
    private static JsonElement Json(string text) => JsonDocument.Parse(text).RootElement;

    private static string Thread(params string[] comments) => """{"id":900,"type":"story","children":[""" + string.Join(",", comments) + "]}";

    private static string Comment(long id, string html, string extra = "") =>
        $$"""{"id":{{id}},"type":"comment","created_at":"2026-12-02T15:04:05.000Z","author":"someone","parent_id":900,"text":{{JsonSerializer.Serialize(html)}},"children":[]{{extra}}}""";

    private static List<BoardJob> Parse(params string[] comments) => JobBoardReader.HackerNews(Json(Thread(comments))).ToList();

    [Fact]
    public void A_pipe_separated_post_gives_company_role_place_way_of_working_type_pay_and_the_first_link()
    {
        var job = Assert.Single(Parse(Comment(901,
            "Borealis Labs (YC W26) | Senior Backend Engineer, Platform Engineer | Austin, TX | ONSITE | Full-time | Visa sponsorship | $150k-$200k + equity | " +
            "<a href=\"https:&#x2F;&#x2F;borealis.example&#x2F;jobs?ref=hn&amp;x=1\" rel=\"nofollow\">https:&#x2F;&#x2F;borealis.example&#x2F;jobs?ref=hn&amp;x=1</a>" +
            "<p>We build tooling for glaciologists &amp; hydrologists.<p>We can sponsor H1B visas. Email <a href=\"mailto:jobs@borealis.example\">jobs@borealis.example</a>")));
        Assert.Equal("901", job.Id);
        Assert.Equal("Borealis Labs (YC W26)", job.Company);
        Assert.Equal("Senior Backend Engineer, Platform Engineer", job.Title);
        Assert.Equal("Austin, TX", job.Location);
        Assert.Equal("US", job.Country);
        Assert.False(job.Remote);
        Assert.Equal("onsite", job.WorkplaceType);
        Assert.Equal("full-time", job.EmploymentType);
        Assert.Equal("$150k-$200k + equity", job.Salary);
        Assert.Equal((150_000m, 200_000m, "USD", "year"), (job.SalaryMin, job.SalaryMax, job.SalaryCurrency, job.SalaryPeriod));
        Assert.Equal("https://borealis.example/jobs?ref=hn&x=1", job.ApplyUrl);
        Assert.Equal("https://news.ycombinator.com/item?id=901", job.SourceUrl);
        Assert.Equal(new DateTime(2026, 12, 2, 15, 4, 5, DateTimeKind.Utc), job.PostedAt!.Value.ToUniversalTime());
        // Paragraphs kept, entities decoded, the visa wording left in for the visa layer, the mailto not used as the apply address.
        Assert.Contains("glaciologists & hydrologists.\n\nWe can sponsor H1B visas.", job.Description);
        Assert.DoesNotContain("<", job.Description);
        Assert.StartsWith("Borealis Labs", job.Description);
    }

    [Fact]
    public void A_remote_post_with_no_link_applies_at_its_comment_and_a_missing_role_is_not_made_up()
    {
        var job = Assert.Single(Parse(Comment(902, "Cinder Works | REMOTE (US only) | Looking for people who like hard problems<p>Tell us about a system you ran.")));
        Assert.True(job.Remote);
        Assert.Equal("remote", job.WorkplaceType);
        Assert.Equal("REMOTE (US only)", job.Location);
        Assert.Equal(JobBoardReader.HackerNewsFallbackTitle, job.Title);
        Assert.Null(job.EmploymentType);
        Assert.Null(job.Salary);
        Assert.Null(job.SalaryMin);
        Assert.Equal("https://news.ycombinator.com/item?id=902", job.ApplyUrl);
    }

    [Fact]
    public void Fields_that_are_not_clearly_stated_stay_empty_and_mixed_statements_are_not_picked_between()
    {
        var job = Assert.Single(Parse(Comment(903, "Dunmore Systems | Staff SRE | Full-time or Contract | Remote, Hybrid | Somewhere nice")));
        Assert.Null(job.EmploymentType);   // two kinds stated
        Assert.True(job.Remote);
        Assert.Null(job.WorkplaceType);    // two ways of working stated
        Assert.Equal("Remote, Hybrid", job.Location);
        Assert.Equal("Staff SRE", job.Title);

        var negated = Assert.Single(Parse(Comment(904, "Ember Freight | Software Engineer | London | No remote | Intern")));
        Assert.False(negated.Remote);
        Assert.Equal("intern", negated.EmploymentType);
        Assert.Equal("GB", negated.Country);
    }

    [Theory]
    [InlineData("$150k-$200k", 150_000, 200_000)]
    [InlineData("$150,000 - $200,000", 150_000, 200_000)]
    [InlineData("$150-200k", 150_000, 200_000)]
    [InlineData("$120K to $160K base", 120_000, 160_000)]
    public void A_simple_yearly_dollar_range_becomes_numbers(string pay, int low, int high)
    {
        var job = Assert.Single(Parse(Comment(910, $"Fenwick Data | Data Engineer | Remote | {pay}")));
        Assert.Equal(pay, job.Salary);
        Assert.Equal((low, high), ((int)job.SalaryMin!, (int)job.SalaryMax!));
    }

    [Theory]
    [InlineData("$90/hr")]
    [InlineData("$80-$100/hour")]
    [InlineData("$150k")]
    [InlineData("CAD $120k-$150k")]
    [InlineData("£70k-£90k")]
    [InlineData("$200k-$150k")]
    public void Pay_that_is_not_plainly_a_yearly_dollar_range_keeps_its_words_but_no_numbers(string pay)
    {
        var job = Assert.Single(Parse(Comment(911, $"Gable Co | Backend Developer | Remote | {pay}")));
        Assert.Equal(pay, job.Salary);
        Assert.Null(job.SalaryMin);
        Assert.Null(job.SalaryMax);
        Assert.Null(job.SalaryPeriod);
    }

    [Fact]
    public void A_link_in_the_description_is_used_and_a_labelled_link_is_written_with_its_address()
    {
        var job = Assert.Single(Parse(Comment(920, "Harrow AI | ML Engineer | Boston, MA | Hybrid<p>Apply via <a href=\"https:&#x2F;&#x2F;harrow.example&#x2F;apply\">our form</a> or see <a href=\"mailto:x@harrow.example\">email</a>.")));
        Assert.Equal("https://harrow.example/apply", job.ApplyUrl);
        Assert.Contains("our form (https://harrow.example/apply)", job.Description);
        Assert.Equal("hybrid", job.WorkplaceType);
        Assert.False(job.Remote);

        var bare = Assert.Single(Parse(Comment(921, "Ivory Tower | Developer | Berlin<p>Details at https://ivory.example/careers, thanks.")));
        Assert.Equal("https://ivory.example/careers", bare.ApplyUrl);
    }

    [Fact]
    public void Deleted_dead_empty_nested_and_free_form_comments_are_not_jobs()
    {
        var jobs = Parse(
            """{"id":930,"type":"comment","created_at":"2026-12-02T10:00:00.000Z","author":null,"text":null,"children":[]}""",
            Comment(931, "Jarrow Inc | Engineer | Remote", ""","deleted":true"""),
            Comment(932, "Kestrel Ltd | Engineer | Remote", ""","dead":true"""),
            Comment(933, "   "),
            Comment(934, "Some free text with no pipes at all, hiring everywhere"),
            Comment(935, "Lumen Bio | Engineer | Remote",
                ""","children":[{"id":9351,"type":"comment","text":"Mirage Corp | Engineer | Remote","children":[]}]"""),
            Comment(936, "Narrow Gauge | Engineer | Remote"));
        Assert.Equal(["935", "936"], jobs.Select(j => j.Id));
        Assert.Equal(["Lumen Bio", "Narrow Gauge"], jobs.Select(j => j.Company));
    }

    [Fact]
    public void An_answer_that_is_not_a_thread_is_refused()
    {
        Assert.Throws<JobBoardException>(() => JobBoardReader.HackerNews(Json("""{"hits":[]}""")).ToList());
    }

    // ---- the connector, with HTTP faked ----

    private sealed class Routes(Func<string, (HttpStatusCode, string)> answer) : HttpMessageHandler
    {
        public readonly List<string> Asked = [];
        public readonly List<string> UserAgents = [];
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Asked.Add(request.RequestUri!.ToString());
            UserAgents.Add(request.Headers.UserAgent.ToString());
            var (status, body) = answer(request.RequestUri!.ToString());
            return Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(body) });
        }
    }

    private const string Hits = """
        {"hits":[
          {"objectID":"500","title":"Ask HN: Who wants to be hired? (December 2026)","created_at_i":1796000000,"num_comments":40},
          {"objectID":"400","title":"Ask HN: Who is hiring? (November 2026)","created_at_i":1793000000,"num_comments":300},
          {"objectID":"600","title":"Ask HN: Who is hiring? (December 2026)","created_at_i":1796100000,"num_comments":350},
          {"objectID":"700","title":"Ask HN: Who is hiring? (October 2026)","created_at_i":1790000000,"num_comments":280}
        ]}
        """;

    private static (HackerNewsSource Source, Routes Routes) Source(Func<string, (HttpStatusCode, string)> answer, int max = 3000)
    {
        var routes = new Routes(answer);
        var options = Options.Create(new JobInventoryOptions { Retries = 1, RetryBaseMilliseconds = 0, HostGapMilliseconds = 0, MaxJobsPerBoard = max });
        return (new HackerNewsSource(new BoardHttp(new HttpClient(routes), options), options), routes);
    }

    [Fact]
    public async Task It_finds_the_newest_who_is_hiring_thread_by_its_title_and_reads_it_with_two_calls()
    {
        var (source, routes) = Source(url => url.Contains("/search_by_date") ? (HttpStatusCode.OK, Hits)
            : (HttpStatusCode.OK, Thread(Comment(1, "Opal Maps | Engineer | Remote"), Comment(2, "Pike Street | Developer | Seattle, WA | Full-time"))));
        var reading = await source.ReadAsync("whoishiring", new HashSet<string>(), new ReadingMeter(), CancellationToken.None);
        Assert.Equal(2, reading.Jobs.Count);
        Assert.True(reading.Complete);
        Assert.Equal(2, routes.Asked.Count);
        Assert.Equal("https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=10", routes.Asked[0]);
        Assert.Equal("https://hn.algolia.com/api/v1/items/600", routes.Asked[1]);
        Assert.All(routes.UserAgents, ua => Assert.StartsWith("CareerStudio", ua));
        Assert.Equal("https://news.ycombinator.com/item?id=600", source.PageFor("whoishiring"));
    }

    [Fact]
    public async Task The_page_is_the_users_page_until_a_thread_is_known_and_the_reading_keeps_to_the_most_jobs_allowed()
    {
        var (source, _) = Source(url => url.Contains("/search_by_date") ? (HttpStatusCode.OK, Hits)
            : (HttpStatusCode.OK, Thread(Comment(1, "A One | Engineer | Remote"), Comment(2, "B Two | Engineer | Remote"), Comment(3, "C Three | Engineer | Remote"))), max: 2);
        Assert.Equal("https://news.ycombinator.com/user?id=whoishiring", source.PageFor("whoishiring"));
        var reading = await source.ReadAsync("whoishiring", new HashSet<string>(), new ReadingMeter(), CancellationToken.None);
        Assert.Equal(2, reading.Jobs.Count);
        Assert.False(reading.Complete);
    }

    [Fact]
    public async Task A_board_by_any_other_name_is_not_found_and_asks_nothing()
    {
        var (source, routes) = Source(_ => (HttpStatusCode.OK, Hits));
        var e = await Assert.ThrowsAsync<JobBoardException>(() => source.IdentifyAsync("other", new ReadingMeter(), CancellationToken.None));
        Assert.True(e.NotFound);
        var r = await Assert.ThrowsAsync<JobBoardException>(() => source.ReadAsync("other", new HashSet<string>(), new ReadingMeter(), CancellationToken.None));
        Assert.True(r.NotFound);
        Assert.Empty(routes.Asked);
    }

    [Fact]
    public async Task Identifying_the_board_needs_one_search_and_names_the_thread_as_the_employer()
    {
        var (source, routes) = Source(_ => (HttpStatusCode.OK, Hits));
        var identity = await source.IdentifyAsync("whoishiring", new ReadingMeter(), CancellationToken.None);
        Assert.Equal(new BoardIdentity(true, 350, "Hacker News: Who is hiring?"), identity);
        Assert.Single(routes.Asked);

        var (none, _) = Source(_ => (HttpStatusCode.OK, """{"hits":[{"objectID":"5","title":"Ask HN: Who wants to be hired?","created_at_i":1}]}"""));
        Assert.False((await none.IdentifyAsync("whoishiring", new ReadingMeter(), CancellationToken.None)).Exists);
    }

    [Fact]
    public async Task No_current_thread_and_failing_services_are_reported_not_hidden()
    {
        var (empty, _) = Source(_ => (HttpStatusCode.OK, """{"hits":[]}"""));
        var none = await Assert.ThrowsAsync<JobBoardException>(() => empty.ReadAsync("whoishiring", new HashSet<string>(), new ReadingMeter(), CancellationToken.None));
        Assert.Contains("No current", none.Message);

        var (down, routes) = Source(_ => (HttpStatusCode.BadGateway, ""));
        var failed = await Assert.ThrowsAsync<JobBoardException>(() => down.ReadAsync("whoishiring", new HashSet<string>(), new ReadingMeter(), CancellationToken.None));
        Assert.False(failed.NotFound);
        Assert.Equal(2, routes.Asked.Count); // one try and the one retry allowed here

        var (badThread, _) = Source(url => url.Contains("/search_by_date") ? (HttpStatusCode.OK, Hits) : (HttpStatusCode.NotFound, ""));
        var gone = await Assert.ThrowsAsync<JobBoardException>(() => badThread.ReadAsync("whoishiring", new HashSet<string>(), new ReadingMeter(), CancellationToken.None));
        Assert.True(gone.NotFound);
    }

    [Fact]
    public async Task A_thread_with_deeply_nested_replies_can_still_be_read()
    {
        var nested = "[]";
        for (var i = 0; i < 60; i++) nested = $$"""[{"id":{{9000 + i}},"type":"comment","text":"reply","children":{{nested}}}]""";
        var (source, _) = Source(url => url.Contains("/search_by_date") ? (HttpStatusCode.OK, Hits)
            : (HttpStatusCode.OK, """{"id":600,"children":[{"id":1,"type":"comment","created_at":"2026-12-01T00:00:00Z","text":"Quill Co | Engineer | Remote","children":""" + nested + "}]}"));
        var reading = await source.ReadAsync("whoishiring", new HashSet<string>(), new ReadingMeter(), CancellationToken.None);
        Assert.Equal("Quill Co", Assert.Single(reading.Jobs).Company);
    }
}
