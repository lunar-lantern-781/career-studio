using System.Text.Json;
using CareerStudio.Modules.Jobs.ExternalServices;
using CareerStudio.Modules.Jobs.Managers;

namespace CareerStudio.UnitTests.Jobs;

public class JobBoardReaderTests
{
    private static JsonElement Json(string text) => JsonDocument.Parse(text).RootElement;

    [Fact]
    public void A_greenhouse_board_is_read_as_plain_text_with_the_employers_own_address()
    {
        var jobs = JobBoardReader.Greenhouse(Json("""
            {"jobs":[
              {"id":6280374004,"requisition_id":"2761","title":"Senior  Backend <b>Engineer</b>","absolute_url":"https://boards.greenhouse.io/contoso/jobs/6280374004",
               "location":{"name":"Remote - United States"},"first_published":"2026-12-08T11:01:19-05:00","departments":[{"id":1,"name":"Engineering"}],
               "content":"&lt;p&gt;Build &amp;amp; run services.&lt;/p&gt;&lt;script&gt;alert(1)&lt;/script&gt;&lt;p&gt;C# and SQL.&lt;/p&gt;"},
              {"id":2,"title":"No address","content":"x"},
              {"id":3,"title":"Bad address","absolute_url":"javascript:alert(1)","content":"x"},
              {"title":"No id","absolute_url":"https://boards.greenhouse.io/contoso/jobs/9"},
              "not a job"
            ],"meta":{"total":5}}
            """)).ToList();

        var job = Assert.Single(jobs);
        Assert.Equal(("6280374004", "2761", "Senior Backend b Engineer /b", "Remote - United States", true, "Engineering"), (job.Id, job.Requisition, job.Title, job.Location, job.Remote, job.Department));
        Assert.Equal("https://boards.greenhouse.io/contoso/jobs/6280374004", job.ApplyUrl);
        Assert.Equal(new DateTime(2026, 12, 8, 16, 1, 19, DateTimeKind.Utc), job.PostedAt);
        // Markup is gone, entities are text, and a script's contents are not part of the description.
        Assert.Contains("Build & run services.", job.Description);
        Assert.Contains("C# and SQL.", job.Description);
        Assert.DoesNotContain("alert", job.Description);
        Assert.DoesNotContain("<", job.Description);
    }

    [Fact]
    public void A_lever_board_gives_its_parts_as_one_description_and_says_the_country()
    {
        var job = Assert.Single(JobBoardReader.Lever(Json("""
            [{"id":"6ed76ce8-4156-4b60-b120-403538bd66cd","text":"Platform Engineer","country":"sg","workplaceType":"hybrid","createdAt":1786469891368,
              "categories":{"commitment":"Full-time","location":"Singapore, Singapore","team":"Infrastructure"},
              "descriptionPlain":"About the role.","lists":[{"text":"What you will do","content":"<li>Run clusters</li><li>Write Go</li>"}],"additionalPlain":"Benefits.",
              "hostedUrl":"https://jobs.lever.co/contoso/6ed7","applyUrl":"https://jobs.lever.co/contoso/6ed7/apply"}]
            """)));
        Assert.Equal(("Platform Engineer", "Singapore, Singapore", "SG", false, "Infrastructure", "Full-time"), (job.Title, job.Location, job.Country, job.Remote, job.Department, job.EmploymentType));
        Assert.Equal(("https://jobs.lever.co/contoso/6ed7/apply", "https://jobs.lever.co/contoso/6ed7"), (job.ApplyUrl, job.SourceUrl));
        Assert.Contains("About the role.", job.Description);
        Assert.Contains("What you will do", job.Description);
        Assert.Contains("Run clusters", job.Description);
        Assert.Contains("Benefits.", job.Description);
        Assert.Equal(2026, job.PostedAt!.Value.Year);
    }

    [Fact]
    public void An_ashby_board_leaves_out_what_is_not_listed_and_reads_pay_and_place()
    {
        var jobs = JobBoardReader.Ashby(Json("""
            {"apiVersion":"1","jobs":[
              {"id":"a1","title":"Data Engineer","department":"Data","employmentType":"FullTime","location":"New York","isListed":true,"isRemote":true,"workplaceType":"Remote",
               "publishedAt":"2026-11-25T20:53:40.125+00:00","address":{"postalAddress":{"addressCountry":"United States"}},
               "jobUrl":"https://jobs.ashbyhq.com/contoso/a1","applyUrl":"https://jobs.ashbyhq.com/contoso/a1/application","descriptionPlain":"Pipelines in Python.",
               "compensation":{"compensationTierSummary":"$150K – $190K","scrapeableCompensationSalarySummary":null}},
              {"id":"a2","title":"Hidden","isListed":false,"applyUrl":"https://jobs.ashbyhq.com/contoso/a2/application","descriptionPlain":"x"},
              {"id":"a3","title":"Elsewhere","isListed":true,"isRemote":true,"workplaceType":"Hybrid","address":{"postalAddress":{"addressCountry":"Atlantis"}},
               "jobUrl":"https://jobs.ashbyhq.com/contoso/a3","descriptionHtml":"<h1>Who</h1><p>Us.</p>"}
            ]}
            """)).ToList();
        Assert.Equal(["a1", "a3"], jobs.Select(j => j.Id));
        Assert.Equal(("US", true, "Full time", "$150K – $190K", "Pipelines in Python."), (jobs[0].Country, jobs[0].Remote, jobs[0].EmploymentType, jobs[0].Salary, jobs[0].Description));
        // A place of work that is said wins over the older yes-or-no; a country the reader does not know is still not the one searched.
        Assert.Equal(("ZZ", false, "https://jobs.ashbyhq.com/contoso/a3"), (jobs[1].Country, jobs[1].Remote, jobs[1].ApplyUrl));
        Assert.Contains("Us.", jobs[1].Description);
    }

    [Fact]
    public void An_answer_that_is_not_a_list_of_jobs_is_refused()
    {
        Assert.Throws<JobBoardException>(() => JobBoardReader.Greenhouse(Json("""{"error":"no"}""")).ToList());
        Assert.Throws<JobBoardException>(() => JobBoardReader.Ashby(Json("[]")).ToList());
    }

    [Theory]
    [InlineData("stripe", true)]
    [InlineData("1password", true)]
    [InlineData("hubspot.jobs_2-x", true)]
    [InlineData("", false)]
    [InlineData("../admin", false)]
    [InlineData("a/b", false)]
    [InlineData("a?x=1", false)]
    [InlineData("a b", false)]
    [InlineData("-a", false)]
    public void A_board_name_is_a_plain_name_and_nothing_that_could_change_the_address(string name, bool ok) =>
        Assert.Equal(ok, JobBoardReader.IsBoardName(name));

    [Theory]
    [InlineData("San Francisco, CA", "US")]
    [InlineData("Remote - United States", "US")]
    [InlineData("New York, NY • Seattle, WA", "US")]
    [InlineData("Remote, US", "US")]
    [InlineData("London, UK", "GB")]
    [InlineData("Dublin, Ireland", "IE")]
    [InlineData("Bengaluru", "IN")]
    [InlineData("Toronto, Canada", "CA")]
    [InlineData("EMEA", "ZZ")]
    [InlineData("Remote", null)]
    [InlineData("Headquarters", null)]
    [InlineData(null, null)]
    public void A_place_with_no_country_given_is_placed_by_what_it_says_or_left_unknown(string? place, string? country) =>
        Assert.Equal(country, JobBoardReader.CountryOfPlace(place));

    [Fact]
    public void The_telling_words_of_a_title_leave_out_seniority_and_small_words()
    {
        Assert.Equal(["Backend", "Engineer"], JobInventoryManager.TitleWords("Senior Backend Engineer II"));
        Assert.Equal([".NET", "Developer"], JobInventoryManager.TitleWords("Sr. .NET Developer"));
        Assert.Equal(["Project", "Manager"], JobInventoryManager.TitleWords("Lead Project Manager (Staff)"));
        Assert.Empty(JobInventoryManager.TitleWords("Senior Lead"));
    }
}
