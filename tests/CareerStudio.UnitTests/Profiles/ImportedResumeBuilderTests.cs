using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;

namespace CareerStudio.UnitTests.Profiles;

public class ImportedResumeBuilderTests
{
    private static ImportedResume Sample(params ImportedJob[] jobs) => new(
        "avery@example.com", "+1 555 0100", "Springfield, IL", "linkedin.com/in/avery-example", null,
        "Backend engineer.\nTen years in financial services.",
        jobs.Length > 0 ? jobs :
        [
            new("Northwind Consulting", "Contoso Bank", "Lead Backend Engineer", "Chicago", "2022-03", null, true, ["Rebuilt the payments ledger.", "  Mentored five engineers. "]),
            new("Fabrikam Inc", null, "Software Developer", null, "2016-06", "2022-02", false, ["Maintained order systems."]),
        ],
        [new("State University", "BSc", "Computer Science", "2016-05", "Cum laude")],
        [new("Cloud Architect", "Example Cloud", "2023-03")],
        [new("Languages", ["C#", "TypeScript"]), new("", ["Docker"]), new("Empty", [])]);

    private static ResumeSection Section(ResumeContent content, string type) => content.Sections.Single(s => s.Type == type);

    [Fact]
    public void Builds_valid_content_with_every_section_and_the_original_wording()
    {
        var result = ImportedResumeBuilder.Build("Avery Example", Sample());
        var content = result.Content!;

        Assert.Empty(result.Warnings);
        Assert.True(ContentValidator.Validate(content).IsValid);
        Assert.Equal(("Avery Example", "avery@example.com", "Springfield, IL"), (content.Contact.FullName, content.Contact.Email, content.Contact.Location));
        Assert.Equal("Backend engineer.\nTen years in financial services.", Section(content, "summary").Entries.Single().Field("text"));

        var jobs = Section(content, "experience").Entries;
        Assert.Equal(2, jobs.Count);
        Assert.Equal(("Northwind Consulting", "Contoso Bank", "Lead Backend Engineer", "2022-03", "", "true"),
            (jobs[0].Field("employer"), jobs[0].Field("client"), jobs[0].Field("title"), jobs[0].Field("start"), jobs[0].Field("end"), jobs[0].Field("current")));
        Assert.Equal(["Rebuilt the payments ledger.", "Mentored five engineers."], jobs[0].Bullets.Select(b => b.Text));
        Assert.Equal(("2016-06", "2022-02", ""), (jobs[1].Field("start"), jobs[1].Field("end"), jobs[1].Field("current")));
        Assert.False(jobs[1].Fields.ContainsKey("client"));

        Assert.Equal(("State University", "BSc", "Computer Science", "2016-05", "Cum laude"),
            (Section(content, "education").Entries[0].Field("institution"), Section(content, "education").Entries[0].Field("degree"),
             Section(content, "education").Entries[0].Field("field"), Section(content, "education").Entries[0].Field("graduation"), Section(content, "education").Entries[0].Field("honors")));
        Assert.Equal("Cloud Architect", Section(content, "certifications").Entries.Single().Field("name"));

        var skills = Section(content, "skills").Entries;
        Assert.Equal(2, skills.Count); // the empty group is dropped
        Assert.Equal(("Languages", "C#,TypeScript"), (skills[0].Field("name"), string.Join(',', skills[0].Bullets.Select(b => b.Text))));
    }

    [Fact]
    public void Every_section_entry_and_bullet_gets_its_own_valid_id()
    {
        var content = ImportedResumeBuilder.Build("Avery Example", Sample()).Content!;
        var ids = content.Sections.Select(s => s.Id)
            .Concat(content.Sections.SelectMany(s => s.Entries).Select(e => e.Id))
            .Concat(content.Sections.SelectMany(s => s.Entries).SelectMany(e => e.Bullets).Select(b => b.Id)).ToList();
        Assert.All(ids, id => Assert.True(ContentValidator.IsValidId(id), id));
        Assert.Equal(ids.Count, ids.Distinct().Count());
    }

    [Theory]
    [InlineData("2019")]        // a year with no month
    [InlineData("March 2019")]
    [InlineData("2019-13")]
    [InlineData("2019-3")]
    public void Dates_that_are_not_a_real_year_and_month_are_left_blank_and_reported(string start)
    {
        var result = ImportedResumeBuilder.Build("A B", Sample(new ImportedJob("Northwind", null, "Engineer", null, start, "2021-06", false, ["Did things."])));
        var job = Section(result.Content!, "experience").Entries.Single();

        Assert.Equal("", job.Field("start"));
        Assert.Equal("2021-06", job.Field("end"));
        Assert.Contains("1 date did not include a month and was left blank", Assert.Single(result.Warnings));
    }

    [Fact]
    public void A_current_job_never_has_an_end_date()
    {
        var result = ImportedResumeBuilder.Build("A B", Sample(new ImportedJob("Northwind", null, "Engineer", null, "2022-01", "2024-01", true, [])));
        var job = Section(result.Content!, "experience").Entries.Single();
        Assert.Equal(("", "true"), (job.Field("end"), job.Field("current")));
    }

    [Fact]
    public void Text_is_cleaned_and_cut_to_the_content_limits()
    {
        var bullets = Enumerable.Range(0, 60).Select(i => (string?)$"Bullet {i}").Append(new string('b', 2000)).Append("  ").Append(null).ToList();
        var result = ImportedResumeBuilder.Build("A\u0000 B", Sample(new ImportedJob(new string('e', 500), null, "Engi\r\nneer", null, null, null, false, bullets)));
        var job = Section(result.Content!, "experience").Entries.Single();

        Assert.Equal("A B", result.Content!.Contact.FullName);
        Assert.Equal(ContentLimits.MaxFieldLength, job.Field("employer").Length);
        Assert.Equal("Engi neer", job.Field("title"));
        Assert.Equal(ContentLimits.MaxBulletsPerEntry, job.Bullets.Count);
        Assert.True(ContentValidator.Validate(result.Content).IsValid);
    }

    [Fact]
    public void Without_any_work_history_no_resume_is_prepared()
    {
        var empty = new ImportedResume(null, null, null, null, null, "Summary only", [], [], [], []);
        var result = ImportedResumeBuilder.Build("A B", empty);
        Assert.Null(result.Content);
        Assert.Contains("No work history", Assert.Single(result.Warnings));

        var blankJobs = ImportedResumeBuilder.Build("A B", Sample(new ImportedJob(" ", null, null, null, null, null, false, [" "])));
        Assert.Null(blankJobs.Content);

        Assert.Null(ImportedResumeBuilder.Build("A B", null).Content);
        Assert.Empty(ImportedResumeBuilder.Build("A B", null).Warnings);
    }

    [Fact]
    public void Missing_lists_are_tolerated()
    {
        var sparse = new ImportedResume(null, null, null, null, null, null,
            [new ImportedJob("Northwind", null, "Engineer", null, null, null, false, null)], null, null, null);
        var content = ImportedResumeBuilder.Build(null, sparse).Content!;
        Assert.Single(Section(content, "experience").Entries);
        Assert.Empty(Section(content, "education").Entries);
        Assert.DoesNotContain(content.Sections, s => s.Type == "certifications");
    }
}
