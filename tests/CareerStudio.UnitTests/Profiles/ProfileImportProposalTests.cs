using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Profiles.DataObjects;
using CareerStudio.Modules.Profiles.ExternalServices;
using CareerStudio.Modules.Profiles.Managers;
using Microsoft.Extensions.Logging.Abstractions;

namespace CareerStudio.UnitTests.Profiles;

/// <summary>Story 5 (ADR 0054): what an upload proposes for the profile's records, from either reader.</summary>
public class ProfileImportProposalTests
{
    private sealed class FakeAi(ResumeExtraction? answer) : IResumeAiExtractor
    {
        public bool IsConfigured => answer is not null;
        public Task<ResumeExtraction> ExtractAsync(string resumeText, CancellationToken ct) => Task.FromResult(answer!);
    }

    private static ResumeImportManager Manager(ResumeExtraction? answer) => new(
        new FakeAi(answer), new RuleBasedResumeExtractor(RoleCatalog.Default, RelatedSkills.Default), RelatedSkills.Default, NullLogger<ResumeImportManager>.Instance);

    private static ProfileImportRecords.SkillScanner Scan(params string[] known) =>
        text => known.Where(k => text.Contains(k, StringComparison.OrdinalIgnoreCase)).ToList();

    private static ImportedResume Resume() => new(null, null, null, "linkedin.com/in/avery", null, null,
        [new ImportedJob("Northwind", "Contoso", "Engineer", null, "2022-03", "2023-01", false, ["Built APIs in C# on Azure."])],
        [new ImportedEducation("MIT", "BS", null, "2015-05", null)],
        [new ImportedCertification("AZ-900", "Microsoft", "March 2020")],
        [],
        Github: "https://github.com/avery", Website: "javascript:alert(1)",
        Projects:
        [
            new ImportedProject("Linter", "Author", "open-source", "A linter written in Go.", "2021-01", null, true, "https://github.com/avery/linter", ["Go", "Docker"]),
            new ImportedProject("Shop", null, "banana", "Storefront", "2020", "2020-06", false, "https://shop.example", ["Java"]),
            new ImportedProject("Bad link", null, null, null, null, null, false, "javascript:alert(1)", []),
            new ImportedProject(null, null, null, "no name", null, null, false, null, []),
        ]);

    [Fact]
    public void Jobs_and_projects_name_a_skill_only_when_the_scanner_finds_it_in_that_records_own_text()
    {
        var records = ProfileImportRecords.FromImported(Resume(), Scan("C#", "Azure", "Go", "Docker", "Java", "Kubernetes")).Records;

        Assert.Equal(["C#", "Azure"], records.Experience[0].Item.Skills); // Kubernetes is known to the scanner but not in this job
        Assert.Equal(["Go", "Docker"], records.Projects[0].Item.Skills);
        Assert.Equal(["Java"], records.Projects[1].Item.Skills);
        Assert.DoesNotContain("Go", records.Projects[1].Item.Skills!); // another project's skill is never carried over
        Assert.Equal([], ProfileImportRecords.FromImported(Resume(), Scan()).Records.Experience[0].Item.Skills);
    }

    [Fact]
    public void Projects_links_kinds_and_dates_are_cleaned_and_nothing_unclear_is_guessed()
    {
        var mapped = ProfileImportRecords.FromImported(Resume(), Scan());
        var (linter, shop, bad) = (mapped.Records.Projects[0].Item, mapped.Records.Projects[1].Item, mapped.Records.Projects[2].Item);

        Assert.Equal(("open-source", "https://github.com/avery/linter", null, null), (linter.Kind, linter.RepositoryUrl, linter.LiveUrl, linter.End));
        Assert.Equal(("personal", null, "https://shop.example/", null, "2020-06"), (shop.Kind, shop.RepositoryUrl, shop.LiveUrl, shop.Start, shop.End)); // unknown kind: personal; a year alone: no month
        Assert.Equal((null, null), (bad.RepositoryUrl, bad.LiveUrl)); // javascript: is dropped
        Assert.Equal(3, mapped.Records.Projects.Count); // the one with no name is left out
        Assert.Contains(mapped.Warnings, w => w.Contains("left out"));
        Assert.Null(mapped.Records.Certifications[0].Item.Earned); // "March 2020" is not a month: left blank
        Assert.Equal(("https://linkedin.com/in/avery", "https://github.com/avery", null), (mapped.Records.Links!.Linkedin, mapped.Records.Links.Github, mapped.Records.Links.Website));
    }

    [Fact]
    public async Task With_the_ai_reader_the_upload_carries_the_proposal_marked_against_the_profile()
    {
        var result = await Manager(new ResumeExtraction("Avery", null, null, [], Resume())).ReadAsync(ResumeFiles.SampleDocx, CancellationToken.None);

        Assert.Equal("ai", result.Method);
        Assert.All(result.Records!.Experience, e => Assert.Equal("new", e.Status));
        Assert.Equal("Linter", result.Records.Projects[0].Item.Title);
        Assert.Equal(3, result.Records.Projects.Count);
    }

    [Fact]
    public async Task The_basic_reader_offers_the_links_it_can_find_and_says_in_words_what_it_cannot_read()
    {
        var docx = ResumeFiles.Docx(["Avery Example", "Senior Software Engineer", "linkedin.com/in/avery-example and github.com/avery-x/repo", "Skills: C#, SQL Server"]);

        var result = await Manager(null).ReadAsync(docx, CancellationToken.None);

        Assert.Equal("basic", result.Method);
        Assert.Equal(("https://linkedin.com/in/avery-example", "https://github.com/avery-x"), (result.Records!.Links!.Linkedin, result.Records.Links.Github));
        Assert.Empty(result.Records.Experience);
        Assert.Contains(result.Records.Notes, n => n.Contains("work history"));
    }

    [Theory]
    [InlineData("see https://www.linkedin.com/in/jo-doe/ today", "https://www.linkedin.com/in/jo-doe", null)]
    [InlineData("code: github.com/jo-doe.", null, "https://github.com/jo-doe")]
    [InlineData("nothing here, notlinkedin.com/in/x and mygithub.com/x", null, null)]
    public void Links_are_found_by_their_address_pattern_only(string text, string? linkedin, string? github)
    {
        var links = ProfileImportRecords.LinksIn(text);
        Assert.Equal((linkedin, github), (links?.Linkedin?.TrimEnd('/'), links?.Github));
    }

    [Fact]
    public void A_second_import_marks_what_is_already_there_and_what_changed_and_drops_nothing()
    {
        var raw = ProfileImportRecords.FromImported(Resume(), Scan("C#")).Records;
        var existingJob = new ExperienceDto(Guid.NewGuid(), "Northwind", "Contoso", "Engineer", null, "2022-03", "2023-01", false, ["Built APIs in C# on Azure."], [new(Guid.NewGuid(), "C#")], "resume");
        var existingProject = new ProjectDto(Guid.NewGuid(), "open-source", "Linter", null, "Edited by hand", "2021-01", null, true, null, null, null, [], "manual");
        var current = new ProfileDto(null, null, null, null, null, null, null, null, [], DateTime.UnixEpoch, null, [existingJob], [existingProject], [], []);

        var marked = ProfileImportRecords.Mark(raw, current);

        Assert.Equal("same", marked.Experience[0].Status);
        Assert.Equal(("changed", existingProject.Id), (marked.Projects[0].Status, marked.Projects[0].ExistingId));
        Assert.Equal("new", marked.Projects[1].Status);
        Assert.Equal("new", marked.Education[0].Status);
        Assert.Equal(raw.Experience.Count, marked.Experience.Count); // marking never removes an item from the proposal
    }
}
