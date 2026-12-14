using System.Net;
using System.Text.Json;
using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Jobs.ExternalServices;
using CareerStudio.Modules.Jobs.Managers;
using Microsoft.Extensions.Options;

namespace CareerStudio.UnitTests.Jobs;

/// <summary>The connectors added for the acquisition engine (ADR 0050), the canonical key, and the careful way of asking.</summary>
public class JobSourceTests
{
    private static JsonElement Json(string text) => JsonDocument.Parse(text).RootElement;

    [Fact]
    public void A_smartrecruiters_posting_says_its_place_way_of_working_industry_and_employer_and_its_description_comes_from_its_own_record()
    {
        var (items, total) = JobBoardReader.SmartRecruitersPage(Json("""
            {"offset":0,"limit":100,"totalFound":778,"content":[
              {"id":"744000166743027","name":"Housekeeping Associate, Anthem Row","refNumber":"REF2285H","company":{"identifier":"Equinox","name":"Equinox"},
               "releasedDate":"2026-12-11T21:34:35.984Z","location":{"city":"Washington","region":"DC","country":"us","remote":false,"hybrid":true,"fullLocation":"Washington, DC, United States"},
               "industry":{"id":"health_wellness_fitness","label":"Health, Wellness And Fitness"},"department":{"label":"Club - Staff"},"typeOfEmployment":{"label":"Part-time"}}
            ]}
            """));
        Assert.Equal(778, total);
        var (description, apply) = JobBoardReader.SmartRecruitersDetail(Json("""
            {"postingUrl":"https://jobs.smartrecruiters.com/Equinox/744000166743027-housekeeping","jobAd":{"sections":{
              "companyDescription":{"title":"About us","text":"<p>A club.</p>"},
              "jobDescription":{"title":"The role","text":"<ul><li>Keep the club clean</li><li>Help members</li></ul><script>x()</script>"},
              "qualifications":{"title":"You have","text":"<p>One year of experience.</p>"}}}}
            """));
        var job = JobBoardReader.SmartRecruitersJob(items[0], "Equinox", description, apply)!;
        Assert.Equal(("744000166743027", "Housekeeping Associate, Anthem Row", "Washington, DC, United States", "US", false), (job.Id, job.Title, job.Location, job.Country, job.Remote));
        Assert.Equal(("hybrid", "Health, Wellness And Fitness", "Equinox", "Part-time", "Club - Staff"), (job.WorkplaceType, job.Industry, job.Company, job.EmploymentType, job.Department));
        Assert.Equal("https://jobs.smartrecruiters.com/Equinox/744000166743027-housekeeping", job.ApplyUrl);
        Assert.Equal(new DateTime(2026, 12, 11, 21, 34, 35, 984, DateTimeKind.Utc), job.PostedAt);
        // The role first, then what is asked for; the company's own blurb last. No markup, no script.
        Assert.StartsWith("The role", job.Description);
        Assert.True(job.Description.IndexOf("You have", StringComparison.Ordinal) < job.Description.IndexOf("About us", StringComparison.Ordinal));
        Assert.DoesNotContain("x()", job.Description);
        Assert.DoesNotContain("<", job.Description);

        // Without its record yet, the posting is still a job, with its own page to apply at and the description to follow.
        var bare = JobBoardReader.SmartRecruitersJob(items[0], "Equinox", null, null)!;
        Assert.Equal(("", "https://jobs.smartrecruiters.com/Equinox/744000166743027"), (bare.Description, bare.ApplyUrl));
    }

    [Fact]
    public void A_usajobs_result_is_a_government_job_with_its_agency_pay_as_numbers_and_closing_date()
    {
        var (jobs, pages) = JobBoardReader.UsaJobs(Json("""
            {"SearchResult":{"SearchResultCount":1,"SearchResultCountAll":1203,"SearchResultItems":[
              {"MatchedObjectId":"812345600","MatchedObjectDescriptor":{
                "PositionID":"VA-26-12345","PositionTitle":"IT Specialist (APPSW)","PositionURI":"https://www.usajobs.gov:443/job/812345600",
                "ApplyURI":["https://www.usajobs.gov:443/job/812345600/apply"],"PositionLocationDisplay":"Austin, Texas",
                "OrganizationName":"Veterans Health Administration","DepartmentName":"Department of Veterans Affairs",
                "PositionSchedule":[{"Name":"Full-time","Code":"1"}],"JobCategory":[{"Name":"Information Technology Management","Code":"2210"}],
                "PositionRemuneration":[{"MinimumRange":"98496.0","MaximumRange":"128043.0","RateIntervalCode":"PA"}],
                "PublicationStartDate":"2026-12-09T00:00:00.0000","ApplicationCloseDate":"2026-12-23T23:59:59.9970",
                "QualificationSummary":"One year of specialized experience.",
                "UserArea":{"Details":{"JobSummary":"Build and run VA systems.","MajorDuties":["Develop software","Support users"],"TeleworkEligible":true,"RemoteIndicator":false}}}}
            ],"UserArea":{"NumberOfPages":"3","IsRadialSearch":false}}}
            """));
        Assert.Equal(3, pages);
        var job = Assert.Single(jobs);
        Assert.Equal(("VA-26-12345", "IT Specialist (APPSW)", "Austin, Texas", "US", "Veterans Health Administration"), (job.Id, job.Title, job.Location, job.Country, job.Company));
        Assert.Equal((98496m, 128043m, "USD", "year", "hybrid", "Government"), (job.SalaryMin!.Value, job.SalaryMax!.Value, job.SalaryCurrency, job.SalaryPeriod, job.WorkplaceType, job.Industry));
        Assert.Equal("https://www.usajobs.gov/job/812345600/apply", job.ApplyUrl);
        Assert.Equal(new DateTime(2026, 12, 23, 23, 59, 59, 997, DateTimeKind.Utc), job.ExpiresAt);
        Assert.Contains("- Develop software", job.Description);
        Assert.Contains("One year of specialized experience.", job.Description);
    }

    [Fact]
    public void Ashby_and_lever_pay_is_kept_as_numbers_when_given_so()
    {
        var ashby = Assert.Single(JobBoardReader.Ashby(Json("""
            {"jobs":[{"id":"a1","title":"Engineer","location":"New York","workplaceType":"Hybrid","jobUrl":"https://jobs.ashbyhq.com/ramp/a1","applyUrl":"https://jobs.ashbyhq.com/ramp/a1/application",
              "descriptionPlain":"Build.","publishedAt":"2026-12-01T00:00:00Z","compensation":{"summaryComponents":[
                {"compensationType":"EquityPercentage","interval":"NONE"},{"compensationType":"Salary","interval":"1 YEAR","currencyCode":"USD","minValue":211400,"maxValue":290600}]}}]}
            """)));
        Assert.Equal((211400m, 290600m, "USD", "year", "hybrid"), (ashby.SalaryMin!.Value, ashby.SalaryMax!.Value, ashby.SalaryCurrency, ashby.SalaryPeriod, ashby.WorkplaceType));
        var lever = Assert.Single(JobBoardReader.Lever(Json("""
            [{"id":"l1","text":"Nurse","categories":{"location":"Denver, CO"},"workplaceType":"onsite","hostedUrl":"https://jobs.lever.co/x/l1","applyUrl":"https://jobs.lever.co/x/l1/apply",
              "descriptionPlain":"Care.","createdAt":1765000000000,"salaryRange":{"min":38,"max":52,"currency":"usd","interval":"per-hour-wage"}}]
            """)));
        Assert.Equal((38m, 52m, "USD", "hour", "onsite"), (lever.SalaryMin!.Value, lever.SalaryMax!.Value, lever.SalaryCurrency, lever.SalaryPeriod, lever.WorkplaceType));
    }

    [Fact]
    public void One_job_has_one_key_however_its_employer_and_title_are_written()
    {
        var key = JobKeys.Canonical("Contoso, Inc.", "Sr. Backend Engineer (Remote)", "Austin, TX, United States", false);
        Assert.Equal(key, JobKeys.Canonical("contoso", "Senior backend engineer", "Austin", false));
        Assert.Equal(32, key.Length);
        // Another town, title or employer is another job.
        Assert.NotEqual(key, JobKeys.Canonical("Contoso", "Senior Backend Engineer", "Dallas, TX", false));
        Assert.NotEqual(key, JobKeys.Canonical("Contoso", "Backend Engineer", "Austin, TX", false));
        Assert.NotEqual(key, JobKeys.Canonical("Fabrikam", "Senior Backend Engineer", "Austin, TX", false));
        // From home is one place, whatever the board calls it.
        Assert.Equal(JobKeys.Canonical("Contoso", "Engineer", "Remote - US", true), JobKeys.Canonical("Contoso", "Engineer", null, true));
        // C# and C++ are not the same title.
        Assert.NotEqual(JobKeys.Title("C# Developer"), JobKeys.Title("C++ Developer"));
    }

    [Theory]
    [InlineData("Bosch", "Robert Bosch GmbH", true)]
    [InlineData("Oscar Health", "Oscar Health", true)]
    [InlineData("Stripe", "Stripe, Inc.", true)]
    [InlineData("Archer Aviation", "Archer Veterinary Clinic", false)]
    [InlineData("Ro", "Rocket Lab", false)]
    public void A_board_counts_as_the_employers_only_when_its_name_is_the_employers(string ours, string theirs, bool same) =>
        Assert.Equal(same, JobInventoryManager.NamesMatch(ours, theirs));

    private sealed class Answers(params (HttpStatusCode Status, string Body)[] answers) : HttpMessageHandler
    {
        public int Asked;
        public readonly List<string> UserAgents = [];
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            UserAgents.Add(request.Headers.UserAgent.ToString());
            var (status, body) = answers[Math.Min(Asked++, answers.Length - 1)];
            return Task.FromResult(new HttpResponseMessage(status) { Content = new StringContent(body) });
        }
    }

    private static BoardHttp Http(Answers answers, int retries = 3) =>
        new(new HttpClient(answers), Options.Create(new JobInventoryOptions { Retries = retries, RetryBaseMilliseconds = 0, HostGapMilliseconds = 0 }));

    [Fact]
    public async Task A_busy_or_failing_service_is_asked_again_a_few_times_and_a_missing_board_is_not()
    {
        var flaky = new Answers((HttpStatusCode.ServiceUnavailable, ""), (HttpStatusCode.TooManyRequests, ""), (HttpStatusCode.OK, """{"jobs":[]}"""));
        var meter = new ReadingMeter();
        using (var doc = await Http(flaky).GetJsonAsync("https://boards-api.greenhouse.io/v1/boards/x/jobs", meter, CancellationToken.None))
            Assert.Equal(JsonValueKind.Object, doc.RootElement.ValueKind);
        Assert.Equal((3, 3, 2), (flaky.Asked, meter.Requests, meter.Retries));

        var gone = new Answers((HttpStatusCode.NotFound, ""));
        var missing = await Assert.ThrowsAsync<JobBoardException>(() => Http(gone).GetJsonAsync("https://api.lever.co/v0/postings/x", new ReadingMeter(), CancellationToken.None));
        Assert.True(missing.NotFound);
        Assert.Equal(1, gone.Asked);

        // Refused is not asked again either; and a service that keeps failing is given up on after the tries.
        var refused = new Answers((HttpStatusCode.Forbidden, ""));
        await Assert.ThrowsAsync<JobBoardException>(() => Http(refused).GetJsonAsync("https://api.lever.co/v0/postings/x", new ReadingMeter(), CancellationToken.None));
        Assert.Equal(1, refused.Asked);
        var down = new Answers((HttpStatusCode.BadGateway, ""));
        var failed = await Assert.ThrowsAsync<JobBoardException>(() => Http(down, retries: 2).GetJsonAsync("https://api.lever.co/v0/postings/x", new ReadingMeter(), CancellationToken.None));
        Assert.False(failed.NotFound);
        Assert.Equal(3, down.Asked);
    }

    [Fact]
    public void The_wait_between_tries_doubles_and_never_exceeds_half_a_minute()
    {
        var http = new BoardHttp(new HttpClient(), Options.Create(new JobInventoryOptions { RetryBaseMilliseconds = 1000 }));
        Assert.InRange(http.Backoff(1).TotalMilliseconds, 800, 1200);
        Assert.InRange(http.Backoff(3).TotalMilliseconds, 3200, 4800);
        Assert.Equal(TimeSpan.FromSeconds(30), http.Backoff(10));
        // The wait a service asks for is kept, within reason.
        Assert.Equal(TimeSpan.FromSeconds(7), http.Backoff(1, TimeSpan.FromSeconds(7)));
        Assert.Equal(TimeSpan.FromSeconds(30), http.Backoff(1, TimeSpan.FromMinutes(5)));
    }

    [Fact]
    public async Task Usajobs_is_given_the_registered_email_as_its_user_agent_and_without_a_key_reads_nothing()
    {
        var answers = new Answers((HttpStatusCode.OK, """{"SearchResult":{"SearchResultCountAll":0,"SearchResultItems":[],"UserArea":{"NumberOfPages":"1"}}}"""));
        var options = Options.Create(new JobInventoryOptions { RetryBaseMilliseconds = 0, HostGapMilliseconds = 0 });
        var http = new BoardHttp(new HttpClient(answers), options);
        var without = new UsaJobsSource(http, options, Options.Create(new UsaJobsOptions()));
        var e = await Assert.ThrowsAsync<JobBoardException>(() => without.ReadAsync("all", new HashSet<string>(), new ReadingMeter(), CancellationToken.None));
        Assert.Contains("developer.usajobs.gov", e.Message);
        Assert.Equal(0, answers.Asked);

        var with = new UsaJobsSource(http, options, Options.Create(new UsaJobsOptions { ApiKey = "test-key", Email = "jobs@example.com" }));
        var reading = await with.ReadAsync("all", new HashSet<string>(), new ReadingMeter(), CancellationToken.None);
        Assert.True(reading.Complete);
        Assert.Equal("jobs@example.com", Assert.Single(answers.UserAgents));
    }
}
