using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using CareerStudio.UnitTests.Profiles;

namespace CareerStudio.IntegrationTests;

[Collection(ApiCollection.Name)]
public class ResumeImportTests(ApiFactory factory)
{
    private const string Url = "/api/v1/profile/import/resume";

    private static MultipartFormDataContent Upload(byte[] content, string fileName = "resume.docx", string field = "file")
    {
        var part = new ByteArrayContent(content);
        part.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        return new MultipartFormDataContent { { part, field, fileName } };
    }

    [Fact]
    public async Task Options_say_whether_ai_is_used_and_what_is_accepted()
    {
        var client = await factory.NewUserClientAsync();
        var body = await (await client.GetAsync("/api/v1/profile/import")).ReadJsonAsync();

        Assert.False(body["aiEnabled"]!.GetValue<bool>()); // no key is configured in tests
        Assert.Equal(5 * 1024 * 1024, body["maxBytes"]!.GetValue<int>());
        Assert.Equal([".docx", ".pdf"], body["accepted"]!.AsArray().Select(a => a!.GetValue<string>()));
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task A_word_or_pdf_resume_is_read_into_a_proposal(bool docx)
    {
        var client = await factory.NewUserClientAsync();

        var response = await client.PostAsync(Url, Upload(docx ? ResumeFiles.SampleDocx : ResumeFiles.SamplePdf, docx ? "cv.docx" : "cv.pdf"));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.ReadJsonAsync();
        Assert.Equal("basic", body["method"]!.GetValue<string>());
        Assert.Equal("Avery Example", body["fullName"]!.GetValue<string>());
        Assert.Equal("Senior Software Engineer", body["currentTitle"]!.GetValue<string>());
        Assert.Equal("Contoso Bank", body["currentClient"]!.GetValue<string>());
        var skills = body["skills"]!.AsArray().Select(s => s!["name"]!.GetValue<string>()).ToArray();
        Assert.Contains("ASP.NET Core", skills);
        Assert.Contains("SQL Server", skills);
        Assert.Equal("technology", body["skills"]![0]!["kind"]!.GetValue<string>());
        Assert.Empty(body["warnings"]!.AsArray());
    }

    [Fact]
    public async Task Reading_a_resume_stores_nothing()
    {
        var client = await factory.NewUserClientAsync();
        var before = await client.GetAsync("/api/v1/profile");

        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync(Url, Upload(ResumeFiles.SampleDocx))).StatusCode);

        var after = await client.GetAsync("/api/v1/profile");
        Assert.Equal(before.ETagOf(), after.ETagOf());
        var profile = await after.ReadJsonAsync();
        Assert.Null(profile["fullName"]);
        Assert.Empty(profile["skills"]!.AsArray());
        Assert.False(Directory.Exists(factory.StorageRoot) && Directory.EnumerateFileSystemEntries(factory.StorageRoot).Any());
    }

    [Fact]
    public async Task The_file_type_is_judged_by_content_not_by_name()
    {
        var client = await factory.NewUserClientAsync();

        // A PDF named .docx is read as the PDF it is.
        var renamed = await client.PostAsync(Url, Upload(ResumeFiles.SamplePdf, "resume.docx"));
        Assert.Equal(HttpStatusCode.OK, renamed.StatusCode);

        // Text named .pdf is refused.
        var fake = await client.PostAsync(Url, Upload("Avery Example, Senior Software Engineer"u8.ToArray(), "resume.pdf"));
        await fake.AssertProblemAsync(HttpStatusCode.UnsupportedMediaType, "unsupported_file");
    }

    [Fact]
    public async Task Missing_empty_damaged_and_oversized_files_are_rejected_with_clear_codes()
    {
        var client = await factory.NewUserClientAsync();

        var wrongField = await client.PostAsync(Url, Upload(ResumeFiles.SampleDocx, field: "document"));
        await wrongField.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");

        var empty = await client.PostAsync(Url, Upload([]));
        await empty.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");

        var damaged = await client.PostAsync(Url, Upload("%PDF-1.7 not really a pdf"u8.ToArray(), "cv.pdf"));
        await damaged.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "file_unreadable");
        Assert.DoesNotContain("Exception", (await damaged.ReadJsonAsync()).ToJsonString());

        var oversized = new byte[5 * 1024 * 1024 + 1];
        "%PDF-"u8.CopyTo(oversized);
        var tooLarge = await client.PostAsync(Url, Upload(oversized, "cv.pdf"));
        await tooLarge.AssertProblemAsync(HttpStatusCode.RequestEntityTooLarge, "payload_too_large");
    }

    [Fact]
    public async Task Upload_requires_authentication_and_the_client_header()
    {
        var anonymous = factory.CreateClient();
        anonymous.DefaultRequestHeaders.Add("X-CareerStudio-Client", "web");
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.PostAsync(Url, Upload(ResumeFiles.SampleDocx))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/v1/profile/import")).StatusCode);

        var client = await factory.NewUserClientAsync();
        client.DefaultRequestHeaders.Remove("X-CareerStudio-Client");
        var response = await client.PostAsync(Url, Upload(ResumeFiles.SampleDocx));
        await response.AssertProblemAsync(HttpStatusCode.BadRequest, "csrf_header_missing");
    }

    [Fact]
    public async Task Name_current_position_and_client_are_saved_with_the_profile()
    {
        var client = await factory.NewUserClientAsync();
        var etag = (await client.GetAsync("/api/v1/profile")).ETagOf();

        var save = await client.SendJsonAsync(HttpMethod.Put, "/api/v1/profile", new
        {
            fullName = "  Avery   Example ", currentTitle = "Senior Software Engineer", currentClient = "Contoso Bank",
            skills = Array.Empty<object>(),
        }, etag);
        Assert.Equal(HttpStatusCode.OK, save.StatusCode);

        var body = await (await client.GetAsync("/api/v1/profile")).ReadJsonAsync();
        Assert.Equal("Avery Example", body["fullName"]!.GetValue<string>());
        Assert.Equal("Senior Software Engineer", body["currentTitle"]!.GetValue<string>());
        Assert.Equal("Contoso Bank", body["currentClient"]!.GetValue<string>());

        // Leaving them out clears them (the save replaces the whole profile); too-long values are refused.
        var cleared = await client.SendJsonAsync(HttpMethod.Put, "/api/v1/profile", new { skills = Array.Empty<object>() }, save.ETagOf());
        Assert.Null((await cleared.ReadJsonAsync())["fullName"]);
        var tooLong = await client.SendJsonAsync(HttpMethod.Put, "/api/v1/profile", new { fullName = new string('n', 201), skills = Array.Empty<object>() }, cleared.ETagOf());
        await tooLong.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        Assert.NotNull((await tooLong.ReadJsonAsync())["errors"]!["fullName"]);
    }

    private static object Content(string employer = "Northwind Consulting") => new
    {
        schemaVersion = 1,
        contact = new { fullName = "Avery Example", email = "avery@example.com", phone = "", location = "", linkedin = "", portfolio = "" },
        sections = new object[]
        {
            new { id = "sec_sum", type = "summary", title = "Summary", visible = true, entries = new[] { new { id = "ent_sum", fields = new { text = "Backend engineer." }, bullets = Array.Empty<object>() } } },
            new
            {
                id = "sec_exp", type = "experience", title = "Experience", visible = true,
                entries = new[]
                {
                    new
                    {
                        id = "ent_1",
                        fields = new Dictionary<string, string> { ["employer"] = employer, ["client"] = "Contoso Bank", ["title"] = "Lead Backend Engineer", ["start"] = "2022-03", ["current"] = "true" },
                        bullets = new[] { new { id = "bul_1", text = "Rebuilt the payments ledger." } },
                    },
                },
            },
        },
    };

    [Fact]
    public async Task Setting_a_base_resume_saves_it_as_a_resume_and_links_it_to_the_profile()
    {
        var client = await factory.NewUserClientAsync();
        var before = await client.GetAsync("/api/v1/profile");
        Assert.Null((await before.ReadJsonAsync())["baseResume"]);

        var response = await client.PostAsJsonAsync("/api/v1/profile/base-resume", new { content = Content() });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.NotEqual(before.ETagOf(), response.ETagOf());
        var profile = await response.ReadJsonAsync();
        var baseId = profile["baseResume"]!["id"]!.GetValue<string>();
        Assert.Equal("Base resume", profile["baseResume"]!["name"]!.GetValue<string>());

        // It is an ordinary resume in the library, with the content as given.
        var resume = await (await client.GetAsync($"/api/v1/resumes/{baseId}")).ReadJsonAsync();
        var job = resume["content"]!["sections"]!.AsArray().Single(s => s!["type"]!.GetValue<string>() == "experience")!["entries"]![0]!;
        Assert.Equal("Northwind Consulting", job["fields"]!["employer"]!.GetValue<string>());
        Assert.Equal("Rebuilt the payments ledger.", job["bullets"]![0]!["text"]!.GetValue<string>());

        // Saving the profile afterwards (with the ETag the call returned) keeps the link.
        var save = await client.SendJsonAsync(HttpMethod.Put, "/api/v1/profile", new { fullName = "Avery Example", skills = Array.Empty<object>() }, response.ETagOf());
        Assert.Equal(HttpStatusCode.OK, save.StatusCode);
        Assert.Equal(baseId, (await save.ReadJsonAsync())["baseResume"]!["id"]!.GetValue<string>());

        // A second upload becomes the new base; the first stays in the library.
        var second = await (await client.PostAsJsonAsync("/api/v1/profile/base-resume", new { content = Content("Fabrikam Inc") })).ReadJsonAsync();
        Assert.NotEqual(baseId, second["baseResume"]!["id"]!.GetValue<string>());
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/v1/resumes/{baseId}")).StatusCode);
    }

    [Fact]
    public async Task A_deleted_base_resume_simply_stops_being_the_base_and_other_users_never_see_it()
    {
        var client = await factory.NewUserClientAsync();
        var profile = await (await client.PostAsJsonAsync("/api/v1/profile/base-resume", new { content = Content() })).ReadJsonAsync();
        var baseId = profile["baseResume"]!["id"]!.GetValue<string>();

        var other = await factory.NewUserClientAsync();
        await (await other.GetAsync($"/api/v1/resumes/{baseId}")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        Assert.Null((await (await other.GetAsync("/api/v1/profile")).ReadJsonAsync())["baseResume"]);

        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync($"/api/v1/resumes/{baseId}/archive", null)).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"/api/v1/resumes/{baseId}")).StatusCode);
        Assert.Null((await (await client.GetAsync("/api/v1/profile")).ReadJsonAsync())["baseResume"]);
    }

    [Fact]
    public async Task Base_resume_content_is_validated_like_any_resume()
    {
        var client = await factory.NewUserClientAsync();

        var missing = await client.PostAsJsonAsync("/api/v1/profile/base-resume", new { });
        await missing.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");

        var invalid = await client.PostAsJsonAsync("/api/v1/profile/base-resume", new
        {
            content = new { schemaVersion = 1, contact = new { fullName = "A" }, sections = new[] { new { id = "sec_x", type = "not-a-section", title = "X", visible = true, entries = Array.Empty<object>() } } },
        });
        await invalid.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        Assert.Null((await (await client.GetAsync("/api/v1/profile")).ReadJsonAsync())["baseResume"]);
        Assert.Empty((await (await client.GetAsync("/api/v1/resumes")).ReadJsonAsync())["items"]!.AsArray());
    }
}

public class ImportLimitedFactory : ApiFactory
{
    protected override Dictionary<string, string?> ExtraSettings => new() { ["RateLimit:ImportsPerMinute"] = "2" };
}

public class ImportRateLimitTests(ImportLimitedFactory factory) : IClassFixture<ImportLimitedFactory>
{
    [Fact]
    public async Task Uploads_have_their_own_tighter_limit_per_user()
    {
        var client = await factory.NewUserClientAsync();
        HttpContent File() => new MultipartFormDataContent { { new ByteArrayContent(ResumeFiles.SampleDocx), "file", "cv.docx" } };

        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync("/api/v1/profile/import/resume", File())).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync("/api/v1/profile/import/resume", File())).StatusCode);
        var third = await client.PostAsync("/api/v1/profile/import/resume", File());
        await third.AssertProblemAsync(HttpStatusCode.TooManyRequests, "rate_limited");

        // Other requests, and other users' uploads, are unaffected.
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/profile")).StatusCode);
        var other = await factory.NewUserClientAsync();
        Assert.Equal(HttpStatusCode.OK, (await other.PostAsync("/api/v1/profile/import/resume", File())).StatusCode);
    }
}
