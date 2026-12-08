using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;

namespace CareerStudio.IntegrationTests;

public static class SourceFileHelpers
{
    /// <summary>The base resume of <see cref="TailoringHelpers.BaseContent"/> as the person's own Word file, in their own font.</summary>
    public static byte[] OwnDocx(string skillsLine = "Technologies: Docker, C#, SQL Server, Kubernetes", string secondBullet = "Mentored 5 engineers.")
    {
        static Paragraph P(string text) => new(new Run(
            new RunProperties(new RunFonts { Ascii = "Georgia", HighAnsi = "Georgia" }),
            new Text(text) { Space = SpaceProcessingModeValues.Preserve }));

        using var stream = new MemoryStream();
        using (var doc = WordprocessingDocument.Create(stream, WordprocessingDocumentType.Document))
        {
            doc.AddMainDocumentPart().Document = new Document(new Body(
                P("AVERY EXAMPLE"), P("Backend engineer with 10 years of experience in C#."), P(skillsLine),
                P("Lead Engineer, Northwind"), P("• Rebuilt the payments ledger in C#, cutting processing time by 30%."), P("• " + secondBullet)));
        }
        return stream.ToArray();
    }

    public static Task<HttpResponseMessage> AttachAsync(this HttpClient client, string resumeId, byte[] file, string name = "My Resume (final).docx")
    {
        var content = new ByteArrayContent(file);
        content.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        var request = new HttpRequestMessage(HttpMethod.Post, $"/api/v1/resumes/{resumeId}/source-file")
        {
            Content = new MultipartFormDataContent { { content, "file", name } },
        };
        request.Headers.Add("X-CareerStudio-Client", "web");
        return client.SendAsync(request);
    }

    public static async Task<(List<string> Lines, List<string> Fonts)> ReadDocxAsync(this HttpClient client, string resumeId)
    {
        var response = await client.GetAsync($"/api/v1/resumes/{resumeId}/download");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        using var doc = WordprocessingDocument.Open(new MemoryStream(await response.Content.ReadAsByteArrayAsync()), false);
        var body = doc.MainDocumentPart!.Document!.Body!;
        return (body.Descendants<Paragraph>().Select(p => p.InnerText).ToList(),
            body.Descendants<RunFonts>().Select(f => f.Ascii?.Value ?? "").Distinct().ToList());
    }
}

[Collection(ApiCollection.Name)]
public class SourceFileTests(ApiFactory factory)
{
    private const string Url = PositionHelpers.Url;

    [Fact]
    public async Task The_uploaded_word_file_is_kept_and_is_what_a_word_download_returns()
    {
        var client = await factory.NewUserClientAsync();
        var id = await client.SetBaseResumeAsync();
        Assert.Null((await (await client.GetAsync($"/api/v1/resumes/{id}/source-file")).ReadJsonAsync())["sourceFile"]);

        var attached = await client.AttachAsync(id, SourceFileHelpers.OwnDocx());

        Assert.Equal(HttpStatusCode.OK, attached.StatusCode);
        var info = (await attached.ReadJsonAsync())["sourceFile"]!;
        Assert.Equal(("My Resume final.docx", true, 3, 3),
            (info["fileName"]!.GetValue<string>(), info["current"]!.GetValue<bool>(), info["found"]!.GetValue<int>(), info["total"]!.GetValue<int>()));

        var (lines, fonts) = await client.ReadDocxAsync(id);
        Assert.Equal("AVERY EXAMPLE", lines[0]); // their file, not the standard layout (which would say "Avery Example")
        Assert.Equal(["Georgia"], fonts);
        // PDF is always the standard layout.
        Assert.Equal("application/pdf", (await client.GetAsync($"/api/v1/resumes/{id}/download?format=pdf")).Content.Headers.ContentType!.MediaType);
    }

    [Fact]
    public async Task A_tailored_copy_keeps_the_formatting_of_the_uploaded_file_and_the_original_is_untouched()
    {
        var client = await factory.NewUserClientAsync();
        await client.SetSkillsAsync("C#", "Terraform");
        var baseId = await client.SetBaseResumeAsync();
        await client.AttachAsync(baseId, SourceFileHelpers.OwnDocx());
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();

        var proposal = await (await client.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();
        Assert.Null(proposal["originalFormat"]);
        var all = proposal["changes"]!.AsArray().Where(c => c!["type"]!.GetValue<string>() != "suggest_skill").Select(c => c!["id"]!.GetValue<string>()).ToArray(); // reorder skills + add Terraform
        var applied = await (await client.PostAsJsonAsync($"{Url}/{id}/tailoring/{proposal["id"]}/apply", new { accepted = all })).ReadJsonAsync();

        Assert.True(applied["originalFormat"]!.GetValue<bool>());
        var tailoredId = applied["tailoredResume"]!["id"]!.GetValue<string>();
        var (lines, fonts) = await client.ReadDocxAsync(tailoredId);
        Assert.Equal(
            ["AVERY EXAMPLE", "Backend engineer with 10 years of experience in C#.", "Technologies: C#, SQL Server, Kubernetes, Docker, Terraform",
             "Lead Engineer, Northwind", "• Rebuilt the payments ledger in C#, cutting processing time by 30%.", "• Mentored 5 engineers."], lines);
        Assert.Equal(["Georgia"], fonts);
        Assert.True((await (await client.GetAsync($"/api/v1/resumes/{tailoredId}/source-file")).ReadJsonAsync())["sourceFile"]!["current"]!.GetValue<bool>());

        Assert.Equal("Technologies: Docker, C#, SQL Server, Kubernetes", (await client.ReadDocxAsync(baseId)).Lines[2]);
    }

    [Fact]
    public async Task When_a_change_cannot_be_placed_in_the_file_the_standard_layout_is_used_and_this_is_reported()
    {
        var client = await factory.NewUserClientAsync();
        var baseId = await client.SetBaseResumeAsync();
        // The skills are written as a sentence, which cannot be reordered safely.
        await client.AttachAsync(baseId, SourceFileHelpers.OwnDocx(skillsLine: "I work with Docker and C#, plus SQL Server on Kubernetes"));
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();

        var proposal = await (await client.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();
        var applied = await (await client.PostAsJsonAsync($"{Url}/{id}/tailoring/{proposal["id"]}/apply", new { accepted = new[] { "chg_1" } })).ReadJsonAsync();

        Assert.False(applied["originalFormat"]!.GetValue<bool>());
        var tailoredId = applied["tailoredResume"]!["id"]!.GetValue<string>();
        Assert.Null((await (await client.GetAsync($"/api/v1/resumes/{tailoredId}/source-file")).ReadJsonAsync())["sourceFile"]);
        var (lines, _) = await client.ReadDocxAsync(tailoredId);
        Assert.Equal("Avery Example", lines[0]); // standard layout, with the accepted change in it
        Assert.Contains("Technologies: C#, SQL Server, Kubernetes, Docker", lines);
    }

    [Fact]
    public async Task Without_an_uploaded_file_tailored_copies_use_the_standard_layout()
    {
        var client = await factory.NewUserClientAsync();
        await client.SetBaseResumeAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        var proposal = await (await client.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();

        var applied = await (await client.PostAsJsonAsync($"{Url}/{id}/tailoring/{proposal["id"]}/apply", new { accepted = new[] { "chg_1" } })).ReadJsonAsync();

        Assert.Null(applied["originalFormat"]);
        Assert.Equal("Avery Example", (await client.ReadDocxAsync(applied["tailoredResume"]!["id"]!.GetValue<string>())).Lines[0]);
    }

    [Fact]
    public async Task A_file_that_no_longer_matches_the_resume_is_not_used()
    {
        var client = await factory.NewUserClientAsync();
        var id = await client.SetBaseResumeAsync();
        await client.AttachAsync(id, SourceFileHelpers.OwnDocx());

        var resume = await client.GetAsync($"/api/v1/resumes/{id}");
        var body = await resume.ReadJsonAsync();
        TailoringHelpers.Section(body, "summary")["entries"]![0]!["fields"]!["text"] = "Edited since the upload.";
        Assert.Equal(HttpStatusCode.OK, (await client.PutResumeAsync(body, resume.ETagOf())).StatusCode);

        Assert.False((await (await client.GetAsync($"/api/v1/resumes/{id}/source-file")).ReadJsonAsync())["sourceFile"]!["current"]!.GetValue<bool>());
        var (lines, _) = await client.ReadDocxAsync(id);
        Assert.Contains("Edited since the upload.", lines); // the standard layout with the current wording, not the stale file

        // It can be removed.
        var delete = new HttpRequestMessage(HttpMethod.Delete, $"/api/v1/resumes/{id}/source-file");
        delete.Headers.Add("X-CareerStudio-Client", "web");
        Assert.Equal(HttpStatusCode.NoContent, (await client.SendAsync(delete)).StatusCode);
        Assert.Null((await (await client.GetAsync($"/api/v1/resumes/{id}/source-file")).ReadJsonAsync())["sourceFile"]);
    }

    [Fact]
    public async Task Wrong_files_and_other_peoples_resumes_are_refused()
    {
        var owner = await factory.NewUserClientAsync();
        var id = await owner.SetBaseResumeAsync();
        var stranger = await factory.NewUserClientAsync();

        await (await owner.AttachAsync(id, "just some text"u8.ToArray(), "resume.txt")).AssertProblemAsync(HttpStatusCode.UnsupportedMediaType, "unsupported_file");
        await (await owner.AttachAsync(id, "%PDF-1.7 not really a pdf"u8.ToArray(), "resume.pdf")).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "file_unreadable");
        await (await owner.AttachAsync(id, [0x50, 0x4B, 0x03, 0x04, 1, 2, 3], "broken.docx")).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "file_unreadable");
        // A real Word file, but of some other document.
        var other = await owner.AttachAsync(id, OtherDocument());
        await other.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        Assert.Null((await (await owner.GetAsync($"/api/v1/resumes/{id}/source-file")).ReadJsonAsync())["sourceFile"]);

        await (await stranger.AttachAsync(id, SourceFileHelpers.OwnDocx())).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        await owner.AttachAsync(id, SourceFileHelpers.OwnDocx());
        await (await stranger.GetAsync($"/api/v1/resumes/{id}/source-file")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        await (await stranger.GetAsync($"/api/v1/resumes/{id}/source-file/content")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");

        // The upload needs the client header like every other unsafe request.
        var bare = new HttpClient(factory.Server.CreateHandler()) { BaseAddress = owner.BaseAddress };
        foreach (var header in owner.DefaultRequestHeaders.Where(h => h.Key != "X-CareerStudio-Client")) bare.DefaultRequestHeaders.TryAddWithoutValidation(header.Key, header.Value);
        var noHeader = await bare.PostAsync($"/api/v1/resumes/{id}/source-file", new MultipartFormDataContent { { new ByteArrayContent(SourceFileHelpers.OwnDocx()), "file", "a.docx" } });
        Assert.Equal(HttpStatusCode.BadRequest, noHeader.StatusCode);
    }

    [Fact]
    public async Task The_kept_file_can_be_fetched_for_viewing_exactly_as_uploaded()
    {
        var client = await factory.NewUserClientAsync();
        var id = await client.SetBaseResumeAsync();
        await (await client.GetAsync($"/api/v1/resumes/{id}/source-file/content")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        var file = SourceFileHelpers.OwnDocx();
        await client.AttachAsync(id, file, "Résumé 2026.docx");

        var response = await client.GetAsync($"/api/v1/resumes/{id}/source-file/content");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(file, await response.Content.ReadAsByteArrayAsync());
        Assert.Equal("application/vnd.openxmlformats-officedocument.wordprocessingml.document", response.Content.Headers.ContentType!.MediaType);
        Assert.Equal("inline", response.Content.Headers.ContentDisposition!.DispositionType);
        Assert.Equal("Résumé 2026.docx", response.Content.Headers.ContentDisposition.FileNameStar);
        Assert.Contains("no-store", response.Headers.CacheControl!.ToString());
    }

    [Fact]
    public async Task An_uploaded_pdf_is_kept_for_viewing_and_download_but_cannot_carry_formatting_into_tailored_copies()
    {
        var client = await factory.NewUserClientAsync();
        var baseId = await client.SetBaseResumeAsync();
        // Stands in for the person's own PDF: any real PDF that contains the resume's lines.
        var pdf = await (await client.GetAsync($"/api/v1/resumes/{baseId}/download?format=pdf")).Content.ReadAsByteArrayAsync();
        var marked = pdf.Concat("\n%uploaded by the person\n"u8.ToArray()).ToArray();

        var attached = await client.AttachAsync(baseId, marked, "My resume.pdf");

        Assert.Equal(HttpStatusCode.OK, attached.StatusCode);
        var info = (await attached.ReadJsonAsync())["sourceFile"]!;
        Assert.Equal(("My resume.pdf", "pdf", 3, 3), (info["fileName"]!.GetValue<string>(), info["kind"]!.GetValue<string>(), info["found"]!.GetValue<int>(), info["total"]!.GetValue<int>()));
        Assert.Equal("pdf", (await (await client.GetAsync($"/api/v1/resumes/{baseId}/source-file")).ReadJsonAsync())["sourceFile"]!["kind"]!.GetValue<string>());

        var content = await client.GetAsync($"/api/v1/resumes/{baseId}/source-file/content");
        Assert.Equal("application/pdf", content.Content.Headers.ContentType!.MediaType);
        Assert.Equal(marked, await content.Content.ReadAsByteArrayAsync());
        // Downloading the base resume as PDF gives their own file back; as Word, the standard layout.
        Assert.Equal(marked, await (await client.GetAsync($"/api/v1/resumes/{baseId}/download?format=pdf")).Content.ReadAsByteArrayAsync());
        Assert.Equal("Avery Example", (await client.ReadDocxAsync(baseId)).Lines[0]);

        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        var proposal = await (await client.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();
        var applied = await (await client.PostAsJsonAsync($"{Url}/{id}/tailoring/{proposal["id"]}/apply", new { accepted = new[] { "chg_1" } })).ReadJsonAsync();
        Assert.Null(applied["originalFormat"]);
        var tailoredPdf = await (await client.GetAsync($"/api/v1/resumes/{applied["tailoredResume"]!["id"]}/download?format=pdf")).Content.ReadAsByteArrayAsync();
        Assert.NotEqual(marked, tailoredPdf);
    }

    private static byte[] OtherDocument()
    {
        using var stream = new MemoryStream();
        using (var doc = WordprocessingDocument.Create(stream, WordprocessingDocumentType.Document))
            doc.AddMainDocumentPart().Document = new Document(new Body(new Paragraph(new Run(new Text("Minutes of the allotment society meeting.")))));
        return stream.ToArray();
    }
}
