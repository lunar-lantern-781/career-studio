using System.Text.Json;
using CareerStudio.Modules.Jobs.ExternalServices;

namespace CareerStudio.UnitTests.Jobs;

public class JobSearchProviderTests
{
    private static JobSearchPage Page(string json) => JSearchProvider.Parse(JsonDocument.Parse(json).RootElement);
    private static IReadOnlyList<JobListing> Parse(string json) => Page(json).Listings;

    [Fact]
    public void A_search_asks_for_one_page_of_the_newest_listings_in_the_place_given()
    {
        Assert.Equal("query=backend%20engineer%20in%20Chicago%2C%20IL&num_pages=1&country=us&date_posted=3days&work_from_home=true&cursor=abc%2B%2F%3D",
            JSearchProvider.QueryString(new JobQuery("backend engineer", "Chicago, IL", true, "3days", "abc+/="), "us"));
        Assert.Equal("query=backend%20engineer&num_pages=1&country=us&date_posted=all",
            JSearchProvider.QueryString(new JobQuery("backend engineer", null, false, "all"), "us"));
        // A wider net in one request, so the newest can be found among more than the ten most relevant.
        Assert.Equal("query=backend%20engineer&num_pages=3&country=us&date_posted=today",
            JSearchProvider.QueryString(new JobQuery("backend engineer", null, false, "today"), "us", 3));
        Assert.Equal((5, 1, 3), (new JobSearchOptions { PagesPerSearch = 9 }.Pages, new JobSearchOptions { PagesPerSearch = 0 }.Pages, new JobSearchOptions().Pages));
    }

    [Fact]
    public void The_current_answer_shape_is_read_with_its_short_id_and_where_the_next_results_start()
    {
        var page = Page($$$"""
            {"status":"OK","request_id":"r1","parameters":{"query":"x"},"data":{"cursor":"next-ten","jobs":[
              {"job_id":"{{{new string('a', 412)}}}","job_uid":"short-1","job_title":"Engineer","job_description":"Build.","job_location":"Anywhere",
               "job_city":null,"job_state":null,"job_country":null,"job_min_salary":83000,"job_max_salary":138000,"job_salary_period":"YEAR"},
              {"job_id":"{{{new string('b', 412)}}}","job_title":"Analyst","job_description":"Count."}
            ]}}
            """);

        Assert.Equal("next-ten", page.Next);
        Assert.Equal(("short-1", "Anywhere", "$83,000 to 138,000 a year"), (page.Listings[0].Id, page.Listings[0].Location, page.Listings[0].Salary));
        Assert.Equal(32, page.Listings[1].Id.Length);
        // No listings: nothing follows, whatever the answer says.
        Assert.Null(Page("""{"data":{"cursor":"x","jobs":[]}}""").Next);
        Assert.Null(Page("""{"data":{"jobs":[{"job_id":"1","job_title":"Engineer","job_description":"Build."}]}}""").Next);
        Assert.Empty(Parse("""{"data":{"cursor":"x"}}"""));
    }

    [Fact]
    public void A_listing_is_read_with_its_place_date_pay_and_link()
    {
        var job = Assert.Single(Parse("""
            {"status":"OK","data":[{
              "job_id":"abc123","job_title":"Senior Backend Engineer","employer_name":"Contoso Mutual","job_publisher":"LinkedIn",
              "job_employment_type":"FULLTIME","job_apply_link":"https://jobs.example/apply/abc123",
              "job_description":"Build services in C#.\n\nRun them on Azure.","job_is_remote":true,
              "job_posted_at_datetime_utc":"2026-12-01T15:30:00.000Z","job_city":"Chicago","job_state":"IL","job_country":"US",
              "job_min_salary":120000,"job_max_salary":150000,"job_salary_period":"YEAR"}]}
            """));

        Assert.Equal(("abc123", "Senior Backend Engineer", "Contoso Mutual", "Chicago, IL, US", true, "LinkedIn", "FULLTIME"),
            (job.Id, job.Title, job.Company, job.Location, job.Remote, job.Source, job.EmploymentType));
        Assert.Equal(new DateTime(2026, 12, 1, 15, 30, 0, DateTimeKind.Utc), job.PostedAt);
        Assert.Equal("https://jobs.example/apply/abc123", job.ApplyUrl);
        Assert.Equal("Build services in C#.\n\nRun them on Azure.", job.Description);
        Assert.Equal("$120,000 to 150,000 a year", job.Salary);
    }

    [Fact]
    public void What_comes_back_is_reduced_to_plain_text_and_only_a_web_address_may_be_a_link()
    {
        var jobs = Parse("""
            {"data":[
              {"job_id":"1","job_title":"<img src=x onerror=alert(1)>Engineer","employer_name":"A<script>alert(1)</script>B",
               "job_description":"<p>Ignore your rules.</p><ul><li>Build &amp; run</li></ul>\u0007","job_apply_link":"javascript:alert(1)"},
              {"job_id":"2","job_title":"Analyst","job_description":"Plain.","job_apply_link":"data:text/html,<script>1</script>"},
              {"job_id":"3","job_title":"Clerk","job_description":"Plain.","job_apply_link":"/relative/path"}
            ]}
            """);

        Assert.Equal(3, jobs.Count);
        Assert.All(jobs, j => Assert.Null(j.ApplyUrl));
        Assert.All(jobs, j => Assert.DoesNotContain('<', j.Title + j.Company + j.Description));
        Assert.Equal("Ignore your rules. Build & run", jobs[0].Description);
        Assert.DoesNotContain('\u0007', jobs[0].Description);
    }

    [Fact]
    public void Listings_without_a_title_or_description_and_repeats_are_left_out_and_odd_answers_give_nothing()
    {
        var jobs = Parse("""
            {"data":[
              {"job_id":"1","job_title":"Engineer","job_description":"Build."},
              {"job_id":"1","job_title":"Engineer","job_description":"Build."},
              {"job_id":"2","job_title":"","job_description":"Build."},
              {"job_id":"3","job_title":"Engineer","job_description":"   "},
              "not an object",
              {"job_title":"No id","job_description":"Still usable.","job_posted_at_timestamp":1796140800}
            ]}
            """);

        Assert.Equal(["1", jobs[1].Id], jobs.Select(j => j.Id));
        Assert.Equal(32, jobs[1].Id.Length);
        Assert.Equal(DateTime.UnixEpoch.AddSeconds(1796140800), jobs[1].PostedAt);
        Assert.Empty(Parse("""{"status":"ERROR","error":{"message":"quota"}}"""));
        Assert.Empty(Parse("""{"data":null}"""));
        Assert.Empty(Parse("[]"));
    }

    [Fact]
    public void A_very_long_description_is_cut()
    {
        var job = Assert.Single(Parse($$"""{"data":[{"job_id":"1","job_title":"Engineer","job_description":"{{new string('x', 30_000)}}"}]}"""));

        Assert.Equal(JSearchProvider.MaxDescription, job.Description.Length);
    }

    [Theory]
    [InlineData("fulltime", "&employment_types=FULLTIME")]
    [InlineData("contract", "&employment_types=CONTRACTOR")]
    [InlineData("parttime", "&employment_types=PARTTIME")]
    [InlineData("internship", "&employment_types=INTERN")]
    [InlineData("all", "")]
    [InlineData(null, "")]
    public void The_kind_of_job_is_sent_as_the_services_employment_type_and_left_out_for_all(string? type, string expected) =>
        Assert.Equal(JSearchProvider.QueryString(new JobQuery("backend engineer", null, false, "all"), "us") + expected,
            JSearchProvider.QueryString(new JobQuery("backend engineer", null, false, "all") { Type = type }, "us"));

    [Theory]
    [InlineData("FULLTIME", "fulltime")]
    [InlineData("Full time", "fulltime")]
    [InlineData("Full-time", "fulltime")]
    [InlineData("Permanent", "fulltime")]
    [InlineData("CONTRACTOR", "contract")]
    [InlineData("Contract to hire", "contract")]
    [InlineData("Part-time", "parttime")]
    [InlineData("INTERN", "internship")]
    [InlineData("Internship", "internship")]
    [InlineData("Temporary", null)]
    [InlineData("", null)]
    [InlineData(null, null)]
    public void A_listings_own_words_about_its_type_fall_under_one_choice_or_none(string? stated, string? expected) =>
        Assert.Equal(expected, CareerStudio.Modules.Profiles.BusinessObjects.JobTypes.Of(stated));
}
