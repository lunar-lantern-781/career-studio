using CareerStudio.Modules.Portfolios.BusinessObjects;
using CareerStudio.Modules.Portfolios.DataObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;

namespace CareerStudio.UnitTests.Portfolios;

public class PortfolioRulesTests
{
    [Theory]
    [InlineData("avery-example", null)]
    [InlineData("a1b", null)]
    [InlineData("ab", "Use 3 to 40")]
    [InlineData("Avery", "small letters")]
    [InlineData("avery_example", "small letters")]
    [InlineData("-avery", "small letters")]
    [InlineData("avery--example", "small letters")]
    [InlineData("avery/../admin", "small letters")]
    [InlineData("admin", "not available")]
    [InlineData("api", "not available")]
    [InlineData("signin", "not available")]
    public void An_address_name_is_small_letters_digits_and_hyphens_and_not_one_of_the_applications_own(string slug, string? problem)
    {
        if (problem is null) Assert.Null(PortfolioRules.SlugProblem(slug));
        else Assert.Contains(problem, PortfolioRules.SlugProblem(slug));
    }

    [Fact]
    public void An_address_name_is_suggested_from_the_persons_name()
    {
        Assert.Equal("avery-o-example-unal", PortfolioRules.SlugFrom("Avery O'Example-Ünal"));
        Assert.Equal("", PortfolioRules.SlugFrom("  "));
        Assert.Equal("", PortfolioRules.SlugFrom("李"));       // nothing usable left: the person chooses one
        Assert.Equal("", PortfolioRules.SlugFrom("Admin"));   // never one of the application's own
        Assert.True(PortfolioRules.SlugFrom(new string('a', 80)).Length <= PortfolioRules.MaxSlug);
    }

    [Theory]
    [InlineData("https://github.com/avery", "https://github.com/avery")]
    [InlineData("github.com/avery", "https://github.com/avery")]
    [InlineData("  http://example.com  ", "http://example.com/")]
    [InlineData("javascript:alert(1)", "")]
    [InlineData("data:text/html,<script>alert(1)</script>", "")]
    [InlineData("JaVaScRiPt:alert(1)", "")]
    [InlineData("vbscript:msgbox", "")]
    [InlineData("file:///etc/passwd", "")]
    [InlineData("//evil.example", "")]
    [InlineData("just words", "")]
    [InlineData("localhost", "")]
    [InlineData("", "")]
    public void Only_an_ordinary_web_address_may_be_a_link(string given, string kept)
    {
        Assert.Equal(kept, PortfolioRules.WebAddress(given));
    }

    [Fact]
    public void What_is_saved_is_plain_text_cut_to_size_with_bad_links_reported_and_never_kept()
    {
        var (content, errors) = PortfolioRules.Clean(new PortfolioContent
        {
            Name = "  Avery\u0007 Example  ", Headline = new string('h', 500), About = "First.\r\n\r\nSecond <b>bold</b>.",
            Email = "not an address", ShowEmail = true,
            Links = [new("GitHub", "github.com/avery"), new("Bad", "javascript:alert(1)"), new("", "")],
            Skills = ["C#", "c#", " ", "SQL"],
            Projects = [new("Ledger", "Rebuilt it.", "javascript:alert(1)", ["C#", "C#"]), new("", "", "", [])],
            Experience = [new("Lead Engineer", "Northwind", "2022 – Present", "", ["One", "", "Two"]), new("", "", "", "", [])],
            Education = [new("BSc", "State University", "2014")],
        });

        Assert.Equal("Avery Example", content.Name);
        Assert.Equal(PortfolioRules.MaxHeadline, content.Headline.Length);
        Assert.Contains("<b>bold</b>", content.About); // kept as the text it is: the page never treats it as markup
        Assert.Equal(["https://github.com/avery"], content.Links.Select(l => l.Url));
        Assert.Equal(["C#", "SQL"], content.Skills);
        var project = Assert.Single(content.Projects);
        Assert.Equal(("Ledger", "", "C#"), (project.Name, project.Url, Assert.Single(project.Technologies)));
        Assert.Equal(["One", "Two"], Assert.Single(content.Experience).Points);
        Assert.False(content.ShowEmail);
        Assert.Equal(["content.email", "content.links[1].url", "content.projects[0].url"], errors.Keys.Order());

        Assert.Contains("content.name", PortfolioRules.Clean(new PortfolioContent()).Errors.Keys);
        Assert.Contains("content.email", PortfolioRules.Clean(new PortfolioContent { Name = "A", ShowEmail = true }).Errors.Keys);
        Assert.Empty(PortfolioRules.Clean(new PortfolioContent { Name = "A", Email = "avery@example.com", ShowEmail = true }).Errors);
    }

    [Fact]
    public void Lists_are_cut_to_their_limits()
    {
        var (content, _) = PortfolioRules.Clean(new PortfolioContent
        {
            Name = "A",
            Skills = Enumerable.Range(0, 200).Select(i => $"Skill {i}").ToList(),
            Projects = Enumerable.Range(0, 50).Select(i => new PortfolioProject($"P{i}", "d", "", [])).ToList(),
            Links = Enumerable.Range(0, 30).Select(i => new PortfolioLink($"L{i}", $"https://example.com/{i}")).ToList(),
        });
        Assert.Equal((PortfolioRules.MaxSkills, PortfolioRules.MaxProjects, PortfolioRules.MaxLinks), (content.Skills.Count, content.Projects.Count, content.Links.Count));
    }

    [Fact]
    public void Strangers_are_sent_only_what_the_person_chose_to_show()
    {
        var content = new PortfolioContent
        {
            Name = "Avery Example", Email = "avery@example.com", ShowEmail = false,
            Projects = [new("Shown", "d", "", []), new("Hidden", "d", "", [], Shown: false)],
            Experience = [new("Kept", "A", "", "", []), new("Old job", "B", "", "", [], Shown: false)],
            Education = [new("BSc", "U", "", Shown: false)],
        };
        var seen = PortfolioRules.ForPublic(content);
        Assert.Equal("", seen.Email);
        Assert.Equal(["Shown"], seen.Projects.Select(p => p.Name));
        Assert.Equal(["Kept"], seen.Experience.Select(x => x.Title));
        Assert.Empty(seen.Education);
        Assert.Equal("avery@example.com", PortfolioRules.ForPublic(content with { ShowEmail = true }).Email);
    }

    [Fact]
    public void A_first_portfolio_is_made_from_the_resume_without_the_phone_number_and_with_the_email_not_shown()
    {
        static ResumeSection Section(string type, params ResumeEntry[] entries) => new() { Id = type, Type = type, Title = type, Visible = true, Entries = [.. entries] };
        static ResumeEntry Entry(Dictionary<string, string> fields, params string[] bullets) =>
            new() { Id = Guid.NewGuid().ToString("N"), Fields = fields, Bullets = bullets.Select(b => new ResumeBullet { Id = Guid.NewGuid().ToString("N"), Text = b }).ToList() };
        var resume = new ResumeContent
        {
            Contact = new ContactInfo { FullName = "Avery Example", Email = "avery@example.com", Phone = "+1 555 0100", Location = "Springfield, IL", Linkedin = "linkedin.com/in/avery-example", Portfolio = "not a link" },
            Sections =
            [
                Section(SectionTypes.Summary, Entry(new() { ["text"] = "Backend engineer who builds payment systems." })),
                Section(SectionTypes.Skills, Entry(new() { ["name"] = "Technologies" }, "Docker", "C#")),
                Section(SectionTypes.Experience,
                    Entry(new() { ["title"] = "Lead Engineer", ["employer"] = "Northwind", ["client"] = "Contoso Bank", ["start"] = "2022-03", ["current"] = "true" },
                        "Rebuilt the ledger.", "Mentored five engineers.", "Cut costs.", "A fourth point.", "Environment: C#, SQL Server"),
                    Entry(new() { ["title"] = "Developer", ["employer"] = "Fabrikam", ["start"] = "2016-06", ["end"] = "2022-02" })),
                Section(SectionTypes.Projects, Entry(new() { ["name"] = "Ledger", ["technologies"] = "C#, SQL Server; Azure" }, "Moved it to the cloud.")),
                Section(SectionTypes.Education, Entry(new() { ["institution"] = "State University", ["degree"] = "BSc", ["field"] = "Computer Science", ["graduation"] = "2014-06" })),
                new ResumeSection { Id = "hidden", Type = SectionTypes.Certifications, Title = "Certifications", Visible = false },
            ],
        };

        var p = PortfolioRules.FromResume(resume, "Senior Backend Engineer", ["C#", "SQL Server"]);

        Assert.Equal(("Avery Example", "Senior Backend Engineer", "Springfield, IL", "Backend engineer who builds payment systems."), (p.Name, p.Headline, p.Location, p.About));
        Assert.Equal(("avery@example.com", false), (p.Email, p.ShowEmail));
        Assert.Equal(["https://linkedin.com/in/avery-example"], p.Links.Select(l => l.Url)); // what is not a web address is left out
        Assert.Equal(["C#", "SQL Server", "Docker"], p.Skills);                                // the profile's order first, each once
        Assert.Equal([("Lead Engineer", "Contoso Bank", "2022 – Present"), ("Developer", "Fabrikam", "2016 – 2022")], p.Experience.Select(x => (x.Title, x.Organisation, x.Period)));
        Assert.Equal(["Rebuilt the ledger.", "Mentored five engineers.", "Cut costs."], p.Experience[0].Points);
        var project = Assert.Single(p.Projects);
        Assert.Equal(("Ledger", "Moved it to the cloud."), (project.Name, project.Description));
        Assert.Equal(["C#", "SQL Server", "Azure"], project.Technologies);
        Assert.Equal(("BSc, Computer Science", "State University", "2014"), (p.Education[0].Qualification, p.Education[0].Institution, p.Education[0].Period));
        // The phone number is nowhere in it.
        Assert.DoesNotContain("555", System.Text.Json.JsonSerializer.Serialize(p));

        // No resume at all: an empty start, not an error.
        Assert.Equal("", PortfolioRules.FromResume(null, null, []).Name);
    }
}
