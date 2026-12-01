using System.Net;
using System.Net.Http.Headers;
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
