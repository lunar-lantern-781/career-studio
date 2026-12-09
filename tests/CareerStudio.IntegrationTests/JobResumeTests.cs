using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Profiles.DataObjects;
using CareerStudio.Modules.Profiles.ExternalServices;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace CareerStudio.IntegrationTests;

/// <summary>A stand-in for the AI resume reader: returns the work history of the file <see cref="SourceFileHelpers.OwnDocx"/> builds.</summary>
public sealed class FakeResumeReader : IResumeAiExtractor
{
    public bool IsConfigured => true;
    public bool Empty { get; set; }

    public Task<ResumeExtraction> ExtractAsync(string resumeText, CancellationToken ct) => Task.FromResult(new ResumeExtraction(
        "Avery Example", "Lead Engineer", null, [new ImportedSkillDto("C#", "technology")],
        Empty ? null : new ImportedResume(null, null, null, null, null, "Backend engineer with 10 years of experience in C#.",
            [new ImportedJob("Northwind", null, "Lead Engineer", null, "2022-03", null, true,
                ["Rebuilt the payments ledger in C#, cutting processing time by 30%.", "Mentored 5 engineers."])],
            null, null, [new ImportedSkillGroup("Technologies", ["Docker", "C#", "SQL Server", "Kubernetes"])])));
}

public class ResumeReaderFactory : ApiFactory
{
    public FakeResumeReader Reader { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services => services.AddSingleton<IResumeAiExtractor>(Reader));
    }
}

public static class JobResumeHelpers
{
    public static Task<HttpResponseMessage> UploadJobResumeAsync(this HttpClient client, string positionId, byte[] file, string name = "For this job.docx")
    {
        var content = new ByteArrayContent(file);
        content.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        var request = new HttpRequestMessage(HttpMethod.Post, $"{PositionHelpers.Url}/{positionId}/base-resume")
        {
            Content = new MultipartFormDataContent { { content, "file", name } },
        };
        request.Headers.Add("X-CareerStudio-Client", "web");
        return client.SendAsync(request);
    }
}

public class JobResumeTests(ResumeReaderFactory factory) : IClassFixture<ResumeReaderFactory>
{
    private const string Url = PositionHelpers.Url;

    [Fact]
    public async Task A_position_uses_the_profiles_base_resume_until_one_is_uploaded_for_it()
    {
        factory.Reader.Empty = false;
        var client = await factory.NewUserClientAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        Assert.Null((await (await client.GetAsync($"{Url}/{id}")).ReadJsonAsync())["baseResume"]);

        var profileBase = await client.SetBaseResumeAsync();
        var before = (await (await client.GetAsync($"{Url}/{id}")).ReadJsonAsync())["baseResume"]!;
        Assert.Equal((profileBase, false), (before["id"]!.GetValue<string>(), before["forThisJob"]!.GetValue<bool>()));

        var uploaded = await client.UploadJobResumeAsync(id, SourceFileHelpers.OwnDocx());
        Assert.Equal(HttpStatusCode.OK, uploaded.StatusCode);
        var own = (await uploaded.ReadJsonAsync())["baseResume"]!;
        var ownId = own["id"]!.GetValue<string>();
        Assert.NotEqual(profileBase, ownId);
        Assert.Equal(("Senior Backend Engineer – uploaded resume", true), (own["name"]!.GetValue<string>(), own["forThisJob"]!.GetValue<bool>()));

        // The file is kept with it, and the profile's base resume is untouched.
        var kept = (await (await client.GetAsync($"/api/v1/resumes/{ownId}/source-file")).ReadJsonAsync())["sourceFile"]!;
        Assert.Equal("For this job.docx", kept["fileName"]!.GetValue<string>());
        Assert.Equal(profileBase, (await (await client.GetAsync("/api/v1/profile")).ReadJsonAsync())["baseResume"]!["id"]!.GetValue<string>());

        // Tailoring starts from the uploaded one, and the result is linked to this position as before.
        var proposal = await (await client.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();
        var accepted = proposal["changes"]!.AsArray().Select(c => c!["id"]!.GetValue<string>()).ToArray();
        Assert.NotEmpty(accepted);
        var applied = await (await client.PostAsJsonAsync($"{Url}/{id}/tailoring/{proposal["id"]!.GetValue<string>()}/apply", new { accepted })).ReadJsonAsync();
        Assert.Equal("applied", applied["status"]!.GetValue<string>());
        Assert.True(applied["originalFormat"]!.GetValue<bool>()); // made inside a copy of the uploaded file

        // Going back to the profile's base resume.
        var cleared = await (await client.DeleteAsync($"{Url}/{id}/base-resume")).ReadJsonAsync();
        Assert.Equal((profileBase, false), (cleared["baseResume"]!["id"]!.GetValue<string>(), cleared["baseResume"]!["forThisJob"]!.GetValue<bool>()));
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/v1/resumes/{ownId}")).StatusCode); // still in the library
    }

    [Fact]
    public async Task The_same_file_uploaded_for_another_job_is_not_read_again()
    {
        factory.Reader.Empty = false;
        var client = await factory.NewUserClientAsync();
        var first = (await client.CreatePositionAsync("First job"))["id"]!.GetValue<string>();
        var second = (await client.CreatePositionAsync("Second job"))["id"]!.GetValue<string>();
        var file = SourceFileHelpers.OwnDocx();
        Assert.Equal(HttpStatusCode.OK, (await client.UploadJobResumeAsync(first, file)).StatusCode);

        // The reader now finds nothing, so a second read would fail: the upload works because the file is recognised.
        factory.Reader.Empty = true;
        var again = await client.UploadJobResumeAsync(second, file);
        factory.Reader.Empty = false;

        Assert.Equal(HttpStatusCode.OK, again.StatusCode);
        var resume = (await again.ReadJsonAsync())["baseResume"]!;
        Assert.Equal("Second job – uploaded resume", resume["name"]!.GetValue<string>());
        var content = await (await client.GetAsync($"/api/v1/resumes/{resume["id"]!.GetValue<string>()}")).ReadJsonAsync();
        Assert.Contains("Mentored 5 engineers.", TailoringHelpers.Texts(TailoringHelpers.Section(content, "experience")["entries"]![0]!));

        // Someone else uploading the same bytes gets no shortcut: only the caller's own files are looked at.
        factory.Reader.Empty = true;
        var other = await factory.NewUserClientAsync();
        var theirs = (await other.CreatePositionAsync())["id"]!.GetValue<string>();
        await (await other.UploadJobResumeAsync(theirs, file)).AssertProblemAsync(HttpStatusCode.Conflict, "resume_unreadable");
        factory.Reader.Empty = false;
    }

    [Fact]
    public async Task Changing_the_resume_discards_a_proposal_made_from_the_other_one()
    {
        factory.Reader.Empty = false;
        var client = await factory.NewUserClientAsync();
        await client.SetBaseResumeAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        var proposal = await (await client.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();
        Assert.Equal("proposed", proposal["status"]!.GetValue<string>());

        Assert.Equal(HttpStatusCode.OK, (await client.UploadJobResumeAsync(id, SourceFileHelpers.OwnDocx())).StatusCode);

        Assert.Null((await (await client.GetAsync($"{Url}/{id}/tailoring")).ReadJsonAsync())["tailoring"]);
    }

    [Fact]
    public async Task A_file_whose_work_history_cannot_be_read_is_refused_and_nothing_changes()
    {
        factory.Reader.Empty = true;
        var client = await factory.NewUserClientAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();

        await (await client.UploadJobResumeAsync(id, SourceFileHelpers.OwnDocx())).AssertProblemAsync(HttpStatusCode.Conflict, "resume_unreadable");
        await (await client.UploadJobResumeAsync(id, "not a document"u8.ToArray(), "notes.txt")).AssertProblemAsync(HttpStatusCode.UnsupportedMediaType, "unsupported_file");
        Assert.Null((await (await client.GetAsync($"{Url}/{id}")).ReadJsonAsync())["baseResume"]);
        factory.Reader.Empty = false;
    }

    [Fact]
    public async Task The_page_count_defaults_to_the_resumes_own_and_can_be_chosen_per_position()
    {
        var client = await factory.NewUserClientAsync();
        await client.SetBaseResumeAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();

        var position = await (await client.GetAsync($"{Url}/{id}")).ReadJsonAsync();
        Assert.Null(position["pageTarget"]);
        Assert.Equal(1, position["baseResume"]!["pages"]!.GetValue<int>());

        await (await client.PutAsJsonAsync($"{Url}/{id}/page-target", new { pages = 4 })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        var waiting = await (await client.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();
        Assert.Equal("proposed", waiting["status"]!.GetValue<string>());

        var set = await (await client.PutAsJsonAsync($"{Url}/{id}/page-target", new { pages = 2 })).ReadJsonAsync();
        Assert.Equal(2, set["pageTarget"]!.GetValue<int>());
        Assert.Null((await (await client.GetAsync($"{Url}/{id}/tailoring")).ReadJsonAsync())["tailoring"]); // proposed for the other length

        // The tailored resume's standard layout is fitted to the chosen number of pages.
        var proposal = await (await client.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();
        var accepted = proposal["changes"]!.AsArray().Where(c => c!["type"]!.GetValue<string>() != "suggest_skill").Select(c => c!["id"]!.GetValue<string>()).ToArray();
        var applied = await (await client.PostAsJsonAsync($"{Url}/{id}/tailoring/{proposal["id"]!.GetValue<string>()}/apply", new { accepted })).ReadJsonAsync();
        var pdf = await (await client.GetAsync($"/api/v1/resumes/{applied["tailoredResume"]!["id"]}/download?format=pdf")).Content.ReadAsByteArrayAsync();
        using var document = UglyToad.PdfPig.PdfDocument.Open(pdf);
        Assert.InRange(document.NumberOfPages, 1, 2); // a short resume cannot always be stretched to two pages; never more than chosen

        var back = await (await client.PutAsJsonAsync($"{Url}/{id}/page-target", new { pages = (int?)null })).ReadJsonAsync();
        Assert.Null(back["pageTarget"]);
        var other = await factory.NewUserClientAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await other.PutAsJsonAsync($"{Url}/{id}/page-target", new { pages = 1 })).StatusCode);
    }

    [Fact]
    public async Task Where_an_application_stands_is_the_persons_own_record()
    {
        var client = await factory.NewUserClientAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        // A job starts as saved, and the list says what has been made for it.
        Assert.Equal("saved", (await (await client.GetAsync($"{Url}/{id}")).ReadJsonAsync())["stage"]!.GetValue<string>());
        var row = (await (await client.GetAsync(Url)).ReadJsonAsync())["items"]!.AsArray().Single(p => p!["id"]!.GetValue<string>() == id)!;
        Assert.Equal(("saved", false, false), (row["stage"]!.GetValue<string>(), row["hasReply"]!.GetValue<bool>(), row["hasPrep"]!.GetValue<bool>()));

        // Only the known statuses are taken.
        foreach (var bad in new object?[] { new { stage = "hired" }, new { stage = "" }, new { stage = (string?)null }, new { } })
            await (await client.PutAsJsonAsync($"{Url}/{id}/stage", bad)).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");

        foreach (var stage in new[] { "applied", "interviewing", "offer", "closed", "saved" })
            Assert.Equal(stage, (await (await client.PutAsJsonAsync($"{Url}/{id}/stage", new { stage })).ReadJsonAsync())["stage"]!.GetValue<string>());
        Assert.Equal("applied", (await (await client.PutAsJsonAsync($"{Url}/{id}/stage", new { stage = " Applied " })).ReadJsonAsync())["stage"]!.GetValue<string>());
        row = (await (await client.GetAsync(Url)).ReadJsonAsync())["items"]!.AsArray().Single(p => p!["id"]!.GetValue<string>() == id)!;
        Assert.Equal("applied", row["stage"]!.GetValue<string>());

        // Nobody else can read or change it.
        var other = await factory.NewUserClientAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await other.PutAsJsonAsync($"{Url}/{id}/stage", new { stage = "offer" })).StatusCode);
        Assert.False((await factory.CreateClient().PutAsJsonAsync($"{Url}/{id}/stage", new { stage = "offer" })).IsSuccessStatusCode);
        Assert.Equal("applied", (await (await client.GetAsync($"{Url}/{id}")).ReadJsonAsync())["stage"]!.GetValue<string>());
    }

    [Fact]
    public async Task An_experience_added_for_a_job_goes_into_the_tailored_resume_only()
    {
        var client = await factory.NewUserClientAsync();
        var baseId = await client.SetBaseResumeAsync(); // one job: Lead Engineer, Northwind
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();

        // The person's own facts are checked.
        var invalid = await client.PutAsJsonAsync($"{Url}/{id}/experiences", new { experiences = new[] { new { title = "", employer = "Tailspin", start = "2015", end = "2014-01", current = false } } });
        await invalid.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");

        var saved = await (await client.PutAsJsonAsync($"{Url}/{id}/experiences", new
        {
            experiences = new[] { new { title = "Intern", employer = "Tailspin", start = "2015-06", end = "2015-12", current = false, notes = "Helped test the order system." } },
        })).ReadJsonAsync();
        Assert.Equal(("Tailspin", 4), (saved["experiences"]![0]!["employer"]!.GetValue<string>(), saved["experiences"]![0]!["points"]!.GetValue<int>()));
        await (await client.PutAsJsonAsync($"{Url}/{id}/experiences", new { experiences = new[] { new { title = "Intern", employer = "Tailspin", start = "2015-06", end = "2015-12", current = false, points = 9 } } }))
            .AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");

        var proposal = await (await client.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();
        // No AI in this test, so no points can be written for it, and the proposal says so.
        Assert.Contains(proposal["warnings"]!.AsArray(), w => w!.GetValue<string>().StartsWith("Only 0 points could be written for Intern, Tailspin."));
        var accepted = proposal["changes"]!.AsArray().Where(c => c!["type"]!.GetValue<string>() != "suggest_skill").Select(c => c!["id"]!.GetValue<string>()).ToArray();
        var applied = await (await client.PostAsJsonAsync($"{Url}/{id}/tailoring/{proposal["id"]!.GetValue<string>()}/apply", new { accepted })).ReadJsonAsync();

        // It is in the tailored resume, after the more recent job, with the facts as entered…
        var tailored = await (await client.GetAsync($"/api/v1/resumes/{applied["tailoredResume"]!["id"]}")).ReadJsonAsync();
        var jobs = TailoringHelpers.Section(tailored, "experience")["entries"]!.AsArray();
        Assert.Equal(["Northwind", "Tailspin"], jobs.Select(j => j!["fields"]!["employer"]!.GetValue<string>()));
        Assert.Equal(("Intern", "2015-06", "2015-12"), (jobs[1]!["fields"]!["title"]!.GetValue<string>(), jobs[1]!["fields"]!["start"]!.GetValue<string>(), jobs[1]!["fields"]!["end"]!.GetValue<string>()));
        // …and the resume it was tailored from, and other jobs, do not have it.
        var original = await (await client.GetAsync($"/api/v1/resumes/{baseId}")).ReadJsonAsync();
        Assert.Single(TailoringHelpers.Section(original, "experience")["entries"]!.AsArray());
        var otherJob = (await client.CreatePositionAsync("Another job"))["id"]!.GetValue<string>();
        Assert.Empty((await (await client.GetAsync($"{Url}/{otherJob}")).ReadJsonAsync())["experiences"]!.AsArray());

        // The download shows it.
        var pdf = await (await client.GetAsync($"/api/v1/resumes/{applied["tailoredResume"]!["id"]}/download?format=pdf")).Content.ReadAsByteArrayAsync();
        using var document = UglyToad.PdfPig.PdfDocument.Open(pdf);
        var text = string.Join(" ", document.GetPages().Select(p => p.Text));
        Assert.Contains("Intern, Tailspin", text);
        Assert.Contains("Jun 2015", text);

        // Removing it again.
        var cleared = await (await client.PutAsJsonAsync($"{Url}/{id}/experiences", new { experiences = Array.Empty<object>() })).ReadJsonAsync();
        Assert.Empty(cleared["experiences"]!.AsArray());
        var other = await factory.NewUserClientAsync();
        Assert.Equal(HttpStatusCode.NotFound, (await other.PutAsJsonAsync($"{Url}/{id}/experiences", new { experiences = Array.Empty<object>() })).StatusCode);
    }

    [Fact]
    public async Task Another_users_position_is_not_found()
    {
        var owner = await factory.NewUserClientAsync();
        var id = (await owner.CreatePositionAsync())["id"]!.GetValue<string>();
        var other = await factory.NewUserClientAsync();

        Assert.Equal(HttpStatusCode.NotFound, (await other.UploadJobResumeAsync(id, SourceFileHelpers.OwnDocx())).StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, (await other.DeleteAsync($"{Url}/{id}/base-resume")).StatusCode);
    }
}

[Collection(ApiCollection.Name)]
public class JobResumeWithoutAiTests(ApiFactory factory)
{
    [Fact]
    public async Task Uploading_a_resume_for_a_job_needs_the_ai_reader()
    {
        var client = await factory.NewUserClientAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();

        await (await client.UploadJobResumeAsync(id, SourceFileHelpers.OwnDocx())).AssertProblemAsync(HttpStatusCode.ServiceUnavailable, "ai_unavailable");
    }
}
