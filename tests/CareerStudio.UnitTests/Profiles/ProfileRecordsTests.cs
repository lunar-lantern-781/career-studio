using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Profiles.DataObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
using CareerStudio.Modules.Shared;

namespace CareerStudio.UnitTests.Profiles;

public class SkillYearsTests
{
    private static readonly YearMonth Today = new(2026, 6);
    private static SkillYears.Use Use(string? start, string? end = null, bool current = false) =>
        new(start is null ? null : Parse(start), end is null ? null : Parse(end), current);
    private static YearMonth Parse(string s) => YearMonth.TryParse(s, out var ym) ? ym : throw new ArgumentException(s);

    [Theory]
    [InlineData("2020-01", "2020-12", 12)]
    [InlineData("2020-03", "2020-03", 1)]
    [InlineData("2019-11", "2020-02", 4)]
    public void A_period_counts_both_end_months(string start, string end, int months) =>
        Assert.Equal((months, 0), SkillYears.Compute([Use(start, end)], Today));

    [Fact]
    public void Overlapping_periods_are_counted_once()
    {
        // 2020-01..2020-12 and 2020-06..2021-03 cover 2020-01..2021-03 = 15 months, not 12 + 10.
        Assert.Equal((15, 0), SkillYears.Compute([Use("2020-01", "2020-12"), Use("2020-06", "2021-03")], Today));
    }

    [Fact]
    public void A_period_inside_another_adds_nothing()
        => Assert.Equal((24, 0), SkillYears.Compute([Use("2019-01", "2020-12"), Use("2019-06", "2019-09")], Today));

    [Fact]
    public void Periods_that_touch_are_joined_and_periods_with_a_gap_are_not()
    {
        Assert.Equal((24, 0), SkillYears.Compute([Use("2020-01", "2020-12"), Use("2021-01", "2021-12")], Today));
        Assert.Equal((22, 0), SkillYears.Compute([Use("2020-01", "2020-12"), Use("2021-03", "2021-12")], Today));
    }

    [Fact]
    public void Order_does_not_matter()
        => Assert.Equal(SkillYears.Compute([Use("2018-01", "2018-06"), Use("2020-01", "2020-12"), Use("2019-01", "2019-03")], Today),
            SkillYears.Compute([Use("2019-01", "2019-03"), Use("2020-01", "2020-12"), Use("2018-01", "2018-06")], Today));

    [Fact]
    public void Ongoing_work_counts_to_today_and_overlap_with_a_finished_job_still_counts_once()
    {
        Assert.Equal((18, 0), SkillYears.Compute([Use("2025-01", null, current: true)], Today)); // 2025-01..2026-06
        Assert.Equal((18, 0), SkillYears.Compute([Use("2025-01", null, current: true), Use("2025-03", "2025-08")], Today));
    }

    [Fact]
    public void A_dated_use_without_an_end_is_its_start_month_and_undated_uses_are_counted_apart()
    {
        Assert.Equal((1, 2), SkillYears.Compute([Use("2020-05"), Use(null), Use(null, "2020-01")], Today));
        Assert.Equal((null, 1), SkillYears.Compute([Use(null)], Today));
        Assert.Equal((null, 0), SkillYears.Compute([], Today));
    }

    [Fact]
    public void An_end_before_the_start_does_not_take_months_away()
        => Assert.Equal((1, 0), SkillYears.Compute([Use("2020-05", "2020-01")], Today));
}

public class WebAddressesTests
{
    [Theory]
    [InlineData("https://github.com/avery", "https://github.com/avery")]
    [InlineData("github.com/avery", "https://github.com/avery")]
    [InlineData("  http://example.org/a  ", "http://example.org/a")]
    public void An_ordinary_address_is_kept(string given, string expected) => Assert.Equal((expected, null), WebAddresses.Normalize(given, "Link"));

    [Theory]
    [InlineData("javascript:alert(1)")]
    [InlineData("data:text/html;base64,AAAA")]
    [InlineData("file:///etc/passwd")]
    [InlineData("mailto:a@b.example")]
    [InlineData("ftp://example.org/x")]
    [InlineData("https://user:secret@example.org/")]
    [InlineData("http://localhost/x")]
    [InlineData("two words.com")]
    public void Anything_else_is_refused_in_words(string given)
    {
        var (value, error) = WebAddresses.Normalize(given, "Link");
        Assert.Null(value);
        Assert.StartsWith("Link must be", error);
    }

    [Theory]
    [InlineData("http://127.0.0.1/x")]
    [InlineData("https://10.0.0.5/")]
    [InlineData("http://[::1]/x")]
    [InlineData("http://[2001:db8::1]:8080/")]
    [InlineData("http://2130706433/")]
    [InlineData("https://intranet/x")]
    public void IP_addresses_and_names_without_a_dot_are_refused(string given) => Assert.NotNull(WebAddresses.Normalize(given, "Link").Error);

    [Fact]
    public void International_names_are_stored_in_punycode_so_a_look_alike_shows_what_it_is()
    {
        var (value, error) = WebAddresses.Normalize("https://\u0430pple.com/login", "Link"); // a Cyrillic "a"
        Assert.Null(error);
        Assert.StartsWith("https://xn--", value);
        Assert.Equal(("https://xn--bcher-kva.example/", null), WebAddresses.Normalize("https://b\u00fccher.example", "Link"));
        Assert.NotNull(WebAddresses.Normalize("https://\u0261ithub.com/a", "Link", "github.com").Error); // a look-alike is not github.com
    }

    [Fact]
    public void Empty_means_not_set_and_a_site_can_be_required()
    {
        Assert.Equal((null, null), WebAddresses.Normalize("  ", "Link"));
        Assert.Equal(("https://www.github.com/a", null), WebAddresses.Normalize("https://www.github.com/a", "Link", "github.com"));
        Assert.NotNull(WebAddresses.Normalize("https://notgithub.com/a", "Link", "github.com").Error);
        Assert.NotNull(WebAddresses.Normalize("https://github.com.evil.example/a", "Link", "github.com").Error);
    }
}

public class ProfileRecordRulesTests
{
    private static readonly YearMonth Today = new(2026, 6);

    [Fact]
    public void An_experience_is_cleaned_and_its_dates_checked()
    {
        var (clean, errors) = ProfileRecordRules.Experience(new("  Northwind \n", null, "Lead", null, "2020-01", "2021-02", false, ["  built  it ", ""], ["C#", "c#", " Go "]), Today);
        Assert.True(errors.IsValid);
        Assert.Equal(("Northwind", "2021-02"), (clean.Employer, clean.End));
        Assert.Equal(["built it"], clean.Bullets);
        Assert.Equal(["C#", "Go"], clean.Skills);
    }

    [Fact]
    public void Current_work_ignores_an_end_and_future_months_are_refused()
    {
        Assert.Null(ProfileRecordRules.Experience(new("A", null, "B", null, "2020-01", "2019-01", true, null, null), Today).Clean.End);
        var (_, future) = ProfileRecordRules.Experience(new("A", null, "B", null, "2026-08", null, true, null, null), Today);
        Assert.Contains("start", future.ToDictionary().Keys);
        var (_, order) = ProfileRecordRules.Experience(new("A", null, "B", null, "2020-05", "2020-01", false, null, null), Today);
        Assert.Contains("end", order.ToDictionary().Keys);
    }

    [Fact]
    public void Caps_apply_to_text_bullets_and_skills()
    {
        var (_, errors) = ProfileRecordRules.Experience(new(new string('x', 201), null, "T", null, null, null, false,
            [.. Enumerable.Repeat("b", 41)], [.. Enumerable.Range(0, 41).Select(i => "Skill" + i)]), Today);
        var keys = errors.ToDictionary().Keys;
        Assert.Contains("employer", keys);
        Assert.Contains("bullets", keys);
        Assert.Contains("skills", keys);
    }

    [Fact]
    public void An_error_on_a_point_names_the_place_it_was_sent_in_and_next_month_is_allowed()
    {
        var (_, errors) = ProfileRecordRules.Experience(new("A", null, "B", null, null, null, false, ["", new string('x', 1001)], null), Today);
        Assert.Contains("bullets[1]", errors.ToDictionary().Keys);
        Assert.True(ProfileRecordRules.Experience(new("A", null, "B", null, "2026-07", null, true, null, null), Today).Errors.IsValid);
        Assert.False(ProfileRecordRules.Experience(new("A", null, "B", null, "2026-08", null, true, null, null), Today).Errors.IsValid);
    }

    [Fact]
    public void A_project_needs_a_known_kind_and_web_links()
    {
        var (clean, errors) = ProfileRecordRules.Project(new("Open-Source", "P", null, "line1\nline2", null, null, false, "github.com/a/b", null, null, null), Today);
        Assert.True(errors.IsValid);
        Assert.Equal(("open-source", "https://github.com/a/b", "line1\nline2"), (clean.Kind, clean.RepositoryUrl, clean.Description));
        var (_, bad) = ProfileRecordRules.Project(new("work", "P", null, null, null, null, false, "javascript:x", "data:x", null, null), Today);
        Assert.Equal(["kind", "liveUrl", "repositoryUrl"], bad.ToDictionary().Keys.Order().ToArray());
    }

    [Fact]
    public void Links_must_be_on_their_own_sites()
    {
        var (clean, errors) = ProfileRecordRules.Links(new("linkedin.com/in/a", "https://github.com/a", "", "https://a.example"));
        Assert.True(errors.IsValid);
        Assert.Equal((null, "https://a.example/"), (clean.Portfolio, clean.Website));
        var (_, bad) = ProfileRecordRules.Links(new("https://github.com/a", "https://linkedin.com/a", "javascript:x", null));
        Assert.Equal(["links.github", "links.linkedin", "links.portfolio"], bad.ToDictionary().Keys.Order().ToArray());
    }

    [Fact]
    public void Education_and_certifications_check_their_dates_and_links()
    {
        Assert.False(ProfileRecordRules.Education(new("MIT", null, null, "2020-01", "2019-01", null)).Errors.IsValid);
        Assert.False(ProfileRecordRules.Certification(new("N", null, "2020-05", "2020-01", null)).Errors.IsValid);
        Assert.True(ProfileRecordRules.Certification(new("N", null, "2020-05", "2099-01", "https://example.org/c")).Errors.IsValid); // an expiry may be in the future
    }
}

public class ProfileImportRecordsTests
{
    private static ResumeEntry Entry(string id, Dictionary<string, string> fields, params string[] bullets) =>
        new() { Id = id, Fields = fields, Bullets = bullets.Select((b, i) => new ResumeBullet { Id = $"b{i}", Text = b }).ToList() };

    private static ResumeContent Content() => new()
    {
        Contact = new() { Linkedin = "https://linkedin.com/in/avery", Portfolio = "javascript:alert(1)" },
        Sections =
        [
            new() { Type = SectionTypes.Experience, Entries = [
                Entry("e1", new() { ["employer"] = "Northwind Inc.", ["title"] = "Lead", ["start"] = "2022-03", ["current"] = "true" }, "Rebuilt the ledger in C#."),
                Entry("e2", new() { ["employer"] = "", ["title"] = "No employer" })] },
            new() { Type = SectionTypes.Projects, Entries = [Entry("p1", new() { ["name"] = "Tool", ["employmentEntryId"] = "e1", ["technologies"] = "Go, Docker", ["description"] = "A tool." })] },
            new() { Type = SectionTypes.Education, Entries = [Entry("d1", new() { ["institution"] = "MIT", ["degree"] = "BS", ["graduation"] = "2015-05" })] },
            new() { Type = SectionTypes.Certifications, Entries = [Entry("c1", new() { ["name"] = "AZ-900", ["credentialUrl"] = "data:x" })] },
        ],
    };

    private static ProfileImportRecords.SkillScanner Scan => text => text.Contains("C#") ? ["C#"] : [];

    [Fact]
    public void A_resume_is_mapped_to_proposed_records_with_skills_only_where_the_text_names_them()
    {
        var mapped = ProfileImportRecords.FromResume(Content(), Scan);
        var job = Assert.Single(mapped.Records.Experience);
        Assert.Equal(("new", "Northwind Inc.", "2022-03", true, null), (job.Status, job.Item.Employer, job.Item.Start, job.Item.Current, job.Item.End));
        Assert.Equal(["C#"], job.Item.Skills);
        var project = Assert.Single(mapped.Records.Projects);
        Assert.Equal(("e1", ProjectKinds.Personal), (project.ExperienceKey, project.Item.Kind));
        Assert.Equal(["Go", "Docker"], project.Item.Skills);
        Assert.Null(Assert.Single(mapped.Records.Certifications).Item.CredentialUrl); // a bad link is dropped, not kept
        Assert.Equal(("https://linkedin.com/in/avery", null), (mapped.Records.Links!.Linkedin, mapped.Records.Links.Portfolio));
        Assert.Single(mapped.Warnings); // the entry with no employer was left out, and said so
    }

    private static ProfileDto Profile(params ExperienceDto[] jobs) =>
        new(null, null, null, null, null, null, null, null, [], DateTime.UnixEpoch, new ProfileLinksDto("https://linkedin.com/in/avery", null, null, null), jobs, [], [], []);

    [Fact]
    public void Items_are_marked_new_same_or_changed_and_links_already_held_are_dropped()
    {
        var raw = ProfileImportRecords.FromResume(Content(), Scan).Records;
        var same = new ExperienceDto(Guid.NewGuid(), "NORTHWIND, Inc", null, "lead", null, "2022-03", null, true, ["Rebuilt the ledger in C#."], [new(Guid.NewGuid(), "c#")], "manual");

        var marked = ProfileImportRecords.Mark(raw, Profile(same));
        Assert.Equal(("same", same.Id), (marked.Experience[0].Status, marked.Experience[0].ExistingId));
        Assert.Null(marked.Links); // the LinkedIn address is already there

        var changed = ProfileImportRecords.Mark(raw, Profile(same with { Bullets = ["Something else"] }));
        Assert.Equal("changed", changed.Experience[0].Status);
        var other = ProfileImportRecords.Mark(raw, Profile(same with { Employer = "Contoso" }));
        Assert.Equal(("new", null), (other.Experience[0].Status, other.Experience[0].ExistingId));
    }

    [Fact]
    public void Two_similar_roles_never_claim_the_same_held_record()
    {
        var content = Content();
        content.Sections[0].Entries.Add(Entry("e3", new() { ["employer"] = "Northwind Inc.", ["title"] = "Lead", ["start"] = "2018-01", ["end"] = "2019-01" }));
        var raw = ProfileImportRecords.FromResume(content, Scan).Records;
        var held = new ExperienceDto(Guid.NewGuid(), "Northwind", null, "Lead", null, "2018-01", "2019-01", false, [], [], "manual");

        var marked = ProfileImportRecords.Mark(raw, Profile(held));

        Assert.Equal(("new", "same"), (marked.Experience[0].Status, marked.Experience[1].Status)); // the 2018 role is the held one, by its start month
        Assert.Equal(held.Id, marked.Experience[1].ExistingId);
        Assert.Null(marked.Experience[0].ExistingId);
    }

    [Theory]
    [InlineData("Northwind Inc.", "northwind")]
    [InlineData("  CAFÉ,  Ltd ", "cafe")]
    [InlineData("Acme GmbH", "acme")]
    public void Names_are_compared_without_case_accents_punctuation_or_company_suffixes(string given, string expected) =>
        Assert.Equal(expected, ProfileImportRecords.Norm(given));
}
