using CareerStudio.Modules.Resumes.BusinessObjects;
using static CareerStudio.UnitTests.Resumes.TestContent;

namespace CareerStudio.UnitTests.Resumes;

public class YearMonthTests
{
    [Theory]
    [InlineData("2024-01", true)]
    [InlineData("2024-12", true)]
    [InlineData("2024-13", false)]
    [InlineData("2024-00", false)]
    [InlineData("2024-1", false)]
    [InlineData("24-01", false)]
    [InlineData("2024/01", false)]
    [InlineData("2024-01-15", false)]
    [InlineData("1899-12", false)]
    [InlineData("", false)]
    [InlineData(null, false)]
    public void Parses_only_month_precision(string? input, bool expected) =>
        Assert.Equal(expected, YearMonth.TryParse(input, out _));

    [Fact]
    public void Orders_and_displays()
    {
        Assert.True(YearMonth.TryParse("2023-11", out var a));
        Assert.True(YearMonth.TryParse("2024-02", out var b));
        Assert.True(a < b);
        Assert.Equal("Feb 2024", b.ToDisplay());
        Assert.Equal("", YearMonth.Display("not-a-date"));
    }
}

public class TextSanitizerTests
{
    [Fact]
    public void Removes_control_characters_that_are_illegal_in_docx_xml() =>
        Assert.Equal("ab", TextSanitizer.SingleLine("a\u0000\u0001\u000B\u001Fb"));

    [Fact]
    public void Single_line_collapses_line_breaks_and_tabs_to_spaces() =>
        Assert.Equal("a b c d", TextSanitizer.SingleLine(" a\r\nb\nc\td "));

    [Fact]
    public void Multi_line_preserves_line_breaks_and_unifies_them() =>
        Assert.Equal("line 1\nline 2\n\nline 4", TextSanitizer.MultiLine("line 1\r\nline 2  \r\r\nline 4\n\n"));

    [Fact]
    public void Preserves_unicode_including_astral_characters_and_drops_lone_surrogates()
    {
        Assert.Equal("Zoë — 日本語 🚀 ñ", TextSanitizer.SingleLine("Zoë — 日本語 🚀 ñ"));
        Assert.Equal("ab", TextSanitizer.SingleLine("a\uD83Db"));
        Assert.Equal("ab", TextSanitizer.SingleLine("a\uDE80b"));
    }

    [Fact]
    public void Html_is_kept_as_inert_text_not_interpreted() =>
        Assert.Equal("<script>alert(1)</script>", TextSanitizer.SingleLine("<script>alert(1)</script>"));
}

public class ContentNormalizerTests
{
    [Fact]
    public void Tolerates_nulls_everywhere()
    {
        var result = ContentNormalizer.Normalize(new ResumeContent
        {
            Contact = null!,
            Sections = [new ResumeSection { Id = "s1", Type = "experience", Title = null!, Entries = [new ResumeEntry { Id = "e1", Fields = null!, Bullets = null! }] }],
        });

        Assert.Equal("", result.Contact.FullName);
        Assert.Equal("Experience", result.Sections[0].Title);
        Assert.Empty(result.Sections[0].Entries[0].Fields);
        Assert.Empty(result.Sections[0].Entries[0].Bullets);
        Assert.Empty(ContentNormalizer.Normalize(null).Sections);
    }

    [Fact]
    public void Current_role_has_no_end_month()
    {
        var doc = Doc(Section("experience", Entry(("start", "2022-01"), ("end", "2023-01"), ("current", "true"))));
        var entry = ContentNormalizer.Normalize(doc).Sections[0].Entries[0];
        Assert.Equal("true", entry.Field("current"));
        Assert.False(entry.Fields.ContainsKey("end"));
    }

    [Fact]
    public void Empty_fields_are_dropped_but_empty_bullets_keep_their_ids()
    {
        var doc = Doc(Section("experience", Entry(("title", "  "), ("employer", "Northwind")).WithBullets("", "Built things")));
        var entry = ContentNormalizer.Normalize(doc).Sections[0].Entries[0];
        Assert.False(entry.Fields.ContainsKey("title"));
        Assert.Equal(2, entry.Bullets.Count);
    }

    [Fact]
    public void Summary_keeps_line_breaks_but_bullets_do_not()
    {
        var doc = Doc(
            Section("summary", Entry(("text", "one\r\ntwo"))),
            Section("experience", Entry(("title", "Dev")).WithBullets("a\nb")));
        var result = ContentNormalizer.Normalize(doc);
        Assert.Equal("one\ntwo", result.Sections[0].Entries[0].Field("text"));
        Assert.Equal("a b", result.Sections[1].Entries[0].Bullets[0].Text);
    }
}

public class ContentValidatorTests
{
    private static IReadOnlyDictionary<string, string[]> Errors(ResumeContent doc) =>
        ContentValidator.Validate(ContentNormalizer.Normalize(doc)).ToDictionary();

    [Fact]
    public void Blank_resume_is_structurally_valid() =>
        Assert.Empty(Errors(ContentFactory.Blank()));

    [Fact]
    public void Incomplete_draft_is_valid()
    {
        var doc = new ResumeContent { Sections = [Section("experience", Entry(("title", "Dev")))] };
        Assert.Empty(Errors(doc));
    }

    [Fact]
    public void Rejects_unknown_section_type()
    {
        var errors = Errors(Doc(Section("hobbies")));
        Assert.Contains("content.sections[0].type", errors.Keys);
    }

    [Fact]
    public void Rejects_duplicate_and_malformed_ids()
    {
        var a = Section("experience", Entry(("title", "A")), Entry(("title", "B")));
        a.Entries[1].Id = a.Entries[0].Id;
        var b = Section("custom");
        b.Id = "has spaces!";
        var errors = Errors(Doc(a, b));
        Assert.Contains("content.sections[0].entries[1].id", errors.Keys);
        Assert.Contains("content.sections[1].id", errors.Keys);
    }

    [Fact]
    public void Rejects_a_second_instance_of_a_standard_section_but_allows_many_custom()
    {
        Assert.Contains("content.sections[1].type", Errors(Doc(Section("skills"), Section("skills"))).Keys);
        Assert.Empty(Errors(Doc(Section("custom"), Section("custom"))));
    }

    [Theory]
    [InlineData("2024-13")]
    [InlineData("03/2024")]
    [InlineData("2024")]
    public void Rejects_malformed_months(string value)
    {
        var errors = Errors(Doc(Section("experience", Entry(("start", value)))));
        Assert.Contains("content.sections[0].entries[0].fields.start", errors.Keys);
    }

    [Fact]
    public void Rejects_fields_that_do_not_belong_to_the_section_type()
    {
        var errors = Errors(Doc(Section("education", Entry(("employer", "Northwind")))));
        Assert.Contains("content.sections[0].entries[0].fields.employer", errors.Keys);
    }

    [Fact]
    public void Rejects_over_long_values_instead_of_truncating()
    {
        var errors = Errors(Doc(
            Section("summary", Entry(("text", new string('x', ContentLimits.MaxMultilineLength + 1)))),
            Section("experience", Entry(("title", "Dev")).WithBullets(new string('y', ContentLimits.MaxBulletLength + 1)))));
        Assert.Contains("content.sections[0].entries[0].fields.text", errors.Keys);
        Assert.Contains("content.sections[1].entries[0].bullets[0].text", errors.Keys);
    }

    [Fact]
    public void Accepts_values_at_the_limit_and_long_unbroken_urls()
    {
        var doc = Doc(Section("summary", Entry(("text", new string('x', ContentLimits.MaxMultilineLength)))));
        doc.Contact.Portfolio = "https://example.com/" + new string('a', 250);
        Assert.Empty(Errors(doc));
    }

    [Fact]
    public void Rejects_bullets_where_not_allowed_and_multiple_summary_entries()
    {
        var errors = Errors(Doc(
            Section("education", Entry(("institution", "State U")).WithBullets("nope")),
            Section("summary", Entry(("text", "a")), Entry(("text", "b")))));
        Assert.Contains("content.sections[0].entries[0].bullets", errors.Keys);
        Assert.Contains("content.sections[1].entries", errors.Keys);
    }

    [Fact]
    public void Rejects_unsupported_schema_version()
    {
        var doc = Doc();
        doc.SchemaVersion = 99;
        Assert.Contains("content.schemaVersion", Errors(doc).Keys);
    }
}

public class ContentIssueAnalyzerTests
{
    private static IReadOnlyList<ContentIssue> Issues(ResumeContent doc) =>
        ContentIssueAnalyzer.Analyze(ContentNormalizer.Normalize(doc));

    [Fact]
    public void Missing_name_blocks_export()
    {
        var issues = Issues(new ResumeContent());
        var issue = Assert.Single(issues);
        Assert.Equal("contact.name_required", issue.Code);
        Assert.Equal(IssueSeverity.Error, issue.Severity);
        Assert.True(ContentIssueAnalyzer.HasBlockingIssues(issues));
    }

    [Fact]
    public void Complete_resume_has_no_issues()
    {
        var doc = Doc(
            Section("experience", Role("Engineer", "Northwind", "2020-01", "2022-05"), Role("Senior Engineer", "Contoso", "2022-05", null, current: true)),
            Section("skills", Entry(("name", "Languages")).WithBullets("C#", "TypeScript")));
        Assert.Empty(Issues(doc));
    }

    [Theory]
    [InlineData("avery@example.com", false)]
    [InlineData("avery.o'neil+jobs@mail.example.co.uk", false)]
    [InlineData("avery@example", true)]
    [InlineData("avery example.com", true)]
    [InlineData("@example.com", true)]
    public void Validates_email_format(string email, bool expectIssue)
    {
        var doc = Doc();
        doc.Contact.Email = email;
        Assert.Equal(expectIssue, Issues(doc).Any(i => i.Code == "contact.email_invalid"));
    }

    [Theory]
    [InlineData("linkedin.com/in/avery", true)]
    [InlineData("https://www.linkedin.com/in/avery", true)]
    [InlineData("javascript:alert(1)", false)]
    [InlineData("ftp://example.com/x", false)]
    [InlineData("not a url", false)]
    [InlineData("localhost", false)]
    public void Validates_web_urls(string url, bool valid) =>
        Assert.Equal(valid, ContentIssueAnalyzer.IsWebUrl(url));

    [Fact]
    public void Start_after_end_is_a_blocking_error()
    {
        var issues = Issues(Doc(Section("experience", Role("Dev", "Northwind", "2023-06", "2022-01"))));
        Assert.Contains(issues, i => i is { Code: "dates.start_after_end", Severity: IssueSeverity.Error });
    }

    [Fact]
    public void Overlapping_roles_are_flagged_not_rejected()
    {
        var first = Role("Engineer", "Northwind", "2020-01", "2022-06");
        var second = Role("Consultant", "Contoso", "2021-09", null, current: true);
        var issues = Issues(Doc(Section("experience", first, second)));

        var overlap = Assert.Single(issues, i => i.Code == "experience.overlap");
        Assert.Equal(IssueSeverity.Warning, overlap.Severity);
        Assert.Equal(second.Id, overlap.EntryId);
        Assert.False(ContentIssueAnalyzer.HasBlockingIssues(issues));
    }

    [Fact]
    public void Roles_sharing_a_boundary_month_do_not_overlap()
    {
        var issues = Issues(Doc(Section("experience",
            Role("Engineer", "Northwind", "2020-01", "2022-05"),
            Role("Engineer II", "Contoso", "2022-05", "2023-01"))));
        Assert.DoesNotContain(issues, i => i.Code == "experience.overlap");
    }

    [Fact]
    public void Missing_end_without_current_flag_is_a_warning()
    {
        var issues = Issues(Doc(Section("experience", Role("Dev", "Northwind", "2020-01", null))));
        Assert.Contains(issues, i => i is { Code: "experience.end_missing", Severity: IssueSeverity.Warning });
    }

    [Fact]
    public void Blank_entries_produce_no_issues()
    {
        var issues = Issues(Doc(Section("experience", Entry()), Section("education", Entry())));
        Assert.Empty(issues);
    }

    [Fact]
    public void Duplicate_skills_are_flagged_case_insensitively_across_groups()
    {
        var issues = Issues(Doc(Section("skills",
            Entry(("name", "Languages")).WithBullets("C#", "SQL"),
            Entry(("name", "Data")).WithBullets("sql", "Spark"))));
        var dup = Assert.Single(issues, i => i.Code == "skills.duplicate");
        Assert.Contains("sql", dup.Message);
    }

    [Fact]
    public void Project_with_dangling_employment_reference_is_flagged()
    {
        var role = Role("Dev", "Northwind", "2020-01", "2021-01");
        var ok = Entry(("name", "Portal"), ("employmentEntryId", role.Id));
        var dangling = Entry(("name", "Migration"), ("employmentEntryId", "ent_gone"));
        var issues = Issues(Doc(Section("experience", role), Section("projects", ok, dangling)));
        var issue = Assert.Single(issues, i => i.Code == "projects.employment_missing");
        Assert.Equal(dangling.Id, issue.EntryId);
    }

    [Fact]
    public void Certification_expiring_before_earned_is_an_error()
    {
        var issues = Issues(Doc(Section("certifications", Entry(("name", "Cloud Cert"), ("earned", "2024-05"), ("expires", "2023-05")))));
        Assert.Contains(issues, i => i is { Code: "dates.start_after_end", Severity: IssueSeverity.Error });
    }
}
