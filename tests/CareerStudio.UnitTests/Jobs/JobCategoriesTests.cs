using System.Text.Json;
using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Jobs.ExternalServices;

namespace CareerStudio.UnitTests.Jobs;

public class JobCategoriesTests
{
    private static JobListing Job(string? company, string? type = "Full-time", string? source = null, string? link = null, params string[] sources) =>
        new("1", "Engineer", company, null, false, null, source, link, "Build.", type, null, sources);

    [Fact]
    public void A_listing_is_in_the_tab_of_every_board_it_was_found_on()
    {
        var job = Job("Contoso Mutual", sources: ["LinkedIn", "Indeed", "Dice.com", "Monster", "ZipRecruiter"]);

        Assert.Equal([JobCategories.LinkedIn, JobCategories.Indeed, JobCategories.Dice, JobCategories.Monster, JobCategories.Direct], JobCategories.For(job));
        // Results kept from before the sites were read only know the main one.
        Assert.Contains(JobCategories.Indeed, JobCategories.For(new JobListing("1", "Engineer", "Contoso", null, false, null, "Indeed", null, "Build.", null, null)));
        // A board's name inside another word is not that board.
        Assert.DoesNotContain(JobCategories.Dice, JobCategories.For(Job("Contoso", sources: ["Prejudice Free Jobs"])));
    }

    [Theory]
    [InlineData("TEKsystems")]
    [InlineData("Insight Global")]
    [InlineData("Kforce Inc")]
    [InlineData("Robert Half")]
    [InlineData("Lakeshore IT Staffing")]
    [InlineData("Northside Recruiting Group")]
    public void Staffing_firms_and_prime_vendors_are_recognised_by_name_or_by_what_they_call_themselves(string employer)
    {
        Assert.Equal([JobCategories.Vendor], JobCategories.For(Job(employer)));
    }

    [Theory]
    [InlineData("State of Illinois", null)]
    [InlineData("Cook County", null)]
    [InlineData("Texas Department of Transportation", null)]
    [InlineData("Contoso Services", "https://www.governmentjobs.com/careers/example/jobs/1")]
    [InlineData("Contoso Services", "https://careers.example.gov/jobs/1")]
    public void State_and_other_public_bodies_are_recognised_by_name_or_by_where_the_listing_is(string employer, string? link)
    {
        Assert.Equal([JobCategories.Government], JobCategories.For(Job(employer, link: link)));
    }

    [Fact]
    public void A_full_time_job_from_the_employer_itself_is_a_direct_one_and_anything_else_is_only_under_all()
    {
        Assert.Equal([JobCategories.Direct], JobCategories.For(Job("Contoso Mutual", "FULLTIME")));
        Assert.Empty(JobCategories.For(Job("Contoso Mutual", "Contractor")));
        Assert.Empty(JobCategories.For(Job("Contoso Mutual", null)));
        // A vendor's full-time posting is still a vendor's.
        Assert.Equal([JobCategories.Vendor], JobCategories.For(Job("TEKsystems", "Full-time")));
    }

    [Fact]
    public void Every_site_a_listing_is_on_is_read_each_once_the_main_one_first()
    {
        var page = JSearchProvider.Parse(JsonDocument.Parse("""
            {"data":{"jobs":[{"job_id":"1","job_title":"Engineer","job_description":"Build.","job_publisher":"LinkedIn",
              "apply_options":[{"publisher":"LinkedIn","apply_link":"https://a.example"},{"publisher":"Dice","apply_link":"https://b.example"},
                               {"publisher":"<b>Indeed</b>"},{"publisher":null},"odd"]}]}}
            """).RootElement);

        Assert.Equal(["LinkedIn", "Dice", "b Indeed /b"], Assert.Single(page.Listings).Sources);
    }
}
