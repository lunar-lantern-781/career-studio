using System.Net;
using System.Net.Http.Json;
using DocumentFormat.OpenXml.Packaging;
using UglyToad.PdfPig;

namespace CareerStudio.IntegrationTests;

[Collection(ApiCollection.Name)]
public class DownloadTests(ApiFactory factory)
{
    [Fact]
    public async Task Download_is_a_word_file_by_default_named_after_the_resume()
    {
        var client = await factory.NewUserClientAsync();
        var id = await client.SetBaseResumeAsync();

        var response = await client.GetAsync($"/api/v1/resumes/{id}/download");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("application/vnd.openxmlformats-officedocument.wordprocessingml.document", response.Content.Headers.ContentType!.MediaType);
        Assert.Equal("Base resume.docx", response.Content.Headers.ContentDisposition!.FileNameStar ?? response.Content.Headers.ContentDisposition.FileName!.Trim('"'));
        Assert.Contains("no-store", response.Headers.CacheControl!.ToString());
        using var doc = WordprocessingDocument.Open(new MemoryStream(await response.Content.ReadAsByteArrayAsync()), false);
        var text = doc.MainDocumentPart!.Document!.Body!.InnerText;
        Assert.Contains("Avery Example", text);
        Assert.Contains("Rebuilt the payments ledger in C#, cutting processing time by 30%.", text);
    }

    [Theory]
    [InlineData("pdf")]
    [InlineData("PDF")]
    public async Task Pdf_can_be_asked_for(string format)
    {
        var client = await factory.NewUserClientAsync();
        var id = await client.SetBaseResumeAsync();

        var response = await client.GetAsync($"/api/v1/resumes/{id}/download?format={format}");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal("application/pdf", response.Content.Headers.ContentType!.MediaType);
        using var pdf = PdfDocument.Open(await response.Content.ReadAsByteArrayAsync());
        Assert.Contains("Lead Engineer, Northwind", pdf.GetPage(1).Text);
    }

    [Fact]
    public async Task Unknown_formats_and_other_peoples_resumes_are_refused()
    {
        var owner = await factory.NewUserClientAsync();
        var id = await owner.SetBaseResumeAsync();
        var stranger = await factory.NewUserClientAsync();

        await (await owner.GetAsync($"/api/v1/resumes/{id}/download?format=exe")).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        await (await stranger.GetAsync($"/api/v1/resumes/{id}/download")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        await (await stranger.GetAsync($"/api/v1/resumes/{Guid.NewGuid()}/download?format=pdf")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task A_blank_resume_still_downloads()
    {
        var client = await factory.NewUserClientAsync();
        var (resume, _) = await client.CreateResumeAsync("Empty one");

        foreach (var format in new[] { "docx", "pdf" })
            Assert.Equal(HttpStatusCode.OK, (await client.GetAsync($"/api/v1/resumes/{resume["id"]}/download?format={format}")).StatusCode);
    }
}

[Collection(ApiCollection.Name)]
public class PositionFocusTests(ApiFactory factory)
{
    private const string Url = PositionHelpers.Url;

    [Fact]
    public async Task Keywords_and_notes_are_cleaned_stored_and_returned()
    {
        var client = await factory.NewUserClientAsync();

        var response = await client.PostAsJsonAsync(Url, new
        {
            title = "Engineer", description = PositionHelpers.Description,
            keywords = new[] { " payments ", "PCI  DSS", "Payments", "" }, notes = "  Lead with the ledger work.\r\nMention mentoring.  ",
        });
        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var id = (await response.ReadJsonAsync())["id"]!.GetValue<string>();

        var position = await (await client.GetAsync($"{Url}/{id}")).ReadJsonAsync();
        Assert.Equal(["payments", "PCI DSS"], position["keywords"]!.AsArray().Select(k => k!.GetValue<string>()));
        Assert.Equal("Lead with the ledger work.\nMention mentoring.", position["notes"]!.GetValue<string>());

        var plain = await client.CreatePositionAsync();
        Assert.Empty(plain["keywords"]!.AsArray());
        Assert.Null(plain["notes"]);
    }

    [Fact]
    public async Task Too_many_or_too_long_keywords_and_notes_are_rejected()
    {
        var client = await factory.NewUserClientAsync();
        object Body(object keywords, string notes = "") => new { title = "Engineer", description = PositionHelpers.Description, keywords, notes };

        var tooMany = await client.PostAsJsonAsync(Url, Body(Enumerable.Range(0, 26).Select(i => $"k{i}")));
        await tooMany.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        Assert.NotNull((await tooMany.ReadJsonAsync())["errors"]!["keywords"]);
        await (await client.PostAsJsonAsync(Url, Body(new[] { new string('k', 61) }))).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        var longNotes = await client.PostAsJsonAsync(Url, Body(Array.Empty<string>(), new string('n', 1001)));
        Assert.NotNull((await longNotes.ReadJsonAsync())["errors"]!["notes"]);
    }

    [Fact]
    public async Task Tailoring_reports_keyword_match_and_offers_profile_skills_the_resume_lacks()
    {
        var client = await factory.NewUserClientAsync();
        await client.SetSkillsAsync("C#", "SQL Server", "Terraform"); // Terraform: in the profile, not in the base resume
        await client.SetBaseResumeAsync();
        var created = await client.PostAsJsonAsync(Url, new { title = "Engineer", clientName = "Contoso", description = PositionHelpers.Description, keywords = new[] { "payments", "Kafka" } });
        var id = (await created.ReadJsonAsync())["id"]!.GetValue<string>();

        var proposal = await (await client.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();

        // Terms: the person's keywords, then the skills the description names (no analysis was run).
        string[] Terms(System.Text.Json.Nodes.JsonNode t) => t["keywordMatch"]!["terms"]!.AsArray()
            .Select(k => $"{k!["term"]!.GetValue<string>()}:{k["status"]!.GetValue<string>()}:{k["inProfile"]!.GetValue<bool>()}").ToArray();
        Assert.Equal(
            ["payments:covered:False", "Kafka:added:False", "C#:covered:True", "ASP.NET Core:added:False", "SQL Server:covered:True", "Kubernetes:covered:False", "Terraform:added:True"],
            Terms(proposal));
        Assert.Equal((57, 100), (proposal["keywordMatch"]!["before"]!.GetValue<int>(), proposal["keywordMatch"]!["after"]!.GetValue<int>()));

        var changes = proposal["changes"]!.AsArray();
        var add = changes.Single(c => c!["type"]!.GetValue<string>() == "add_skill")!;
        Assert.Equal(("Skills · Technologies", "", "Terraform"), (add["where"]!.GetValue<string>(), add["before"]!.GetValue<string>(), add["after"]!.GetValue<string>()));
        // Skills the profile does not list are suggested separately, for the person to tick if they have them.
        Assert.Equal(["Kafka", "ASP.NET Core"], changes.Where(c => c!["type"]!.GetValue<string>() == "suggest_skill").Select(c => c!["after"]!.GetValue<string>()));

        // Accept everything except the added skill: the match is measured again for what was accepted.
        var accepted = changes.Where(c => c!["type"]!.GetValue<string>() is not ("add_skill" or "suggest_skill")).Select(c => c!["id"]!.GetValue<string>()).ToArray();
        var applied = await (await client.PostAsJsonAsync($"{Url}/{id}/tailoring/{proposal["id"]}/apply", new { accepted })).ReadJsonAsync();
        Assert.Equal((57, 57), (applied["keywordMatch"]!["before"]!.GetValue<int>(), applied["keywordMatch"]!["after"]!.GetValue<int>()));
        Assert.Contains("Terraform:missing:True", Terms(applied));
        var tailored = await (await client.GetAsync($"/api/v1/resumes/{applied["tailoredResume"]!["id"]}")).ReadJsonAsync();
        Assert.DoesNotContain("Terraform", TailoringHelpers.Texts(TailoringHelpers.Section(tailored, "skills")["entries"]![0]!));
    }

    [Fact]
    public async Task An_accepted_skill_is_added_to_the_tailored_resume_only()
    {
        var client = await factory.NewUserClientAsync();
        await client.SetSkillsAsync("C#", "Terraform");
        var baseId = await client.SetBaseResumeAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();

        var proposal = await (await client.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();
        var all = proposal["changes"]!.AsArray().Where(c => c!["type"]!.GetValue<string>() != "suggest_skill").Select(c => c!["id"]!.GetValue<string>()).ToArray();
        var applied = await (await client.PostAsJsonAsync($"{Url}/{id}/tailoring/{proposal["id"]}/apply", new { accepted = all })).ReadJsonAsync();

        var tailored = await (await client.GetAsync($"/api/v1/resumes/{applied["tailoredResume"]!["id"]}")).ReadJsonAsync();
        Assert.Equal(["C#", "SQL Server", "Kubernetes", "Docker", "Terraform"], TailoringHelpers.Texts(TailoringHelpers.Section(tailored, "skills")["entries"]![0]!));
        var original = await (await client.GetAsync($"/api/v1/resumes/{baseId}")).ReadJsonAsync();
        Assert.Equal(["Docker", "C#", "SQL Server", "Kubernetes"], TailoringHelpers.Texts(TailoringHelpers.Section(original, "skills")["entries"]![0]!));
        Assert.True(applied["keywordMatch"]!["after"]!.GetValue<int>() < proposal["keywordMatch"]!["after"]!.GetValue<int>()); // the suggested skill was left out
    }

    [Fact]
    public async Task A_suggested_skill_the_person_ticks_is_added_and_raises_the_match()
    {
        var client = await factory.NewUserClientAsync();
        await client.SetSkillsAsync("C#");
        await client.SetBaseResumeAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>(); // names ASP.NET Core and Terraform, which the resume and profile lack

        var proposal = await (await client.PostAsync($"{Url}/{id}/tailoring", null)).ReadJsonAsync();
        var suggested = proposal["changes"]!.AsArray().Where(c => c!["type"]!.GetValue<string>() == "suggest_skill").ToList();
        Assert.Contains(suggested, c => c!["after"]!.GetValue<string>() == "Terraform");
        Assert.All(suggested, c => Assert.Contains("tick it only if you have this skill", c!["reason"]!.GetValue<string>()));

        var all = proposal["changes"]!.AsArray().Select(c => c!["id"]!.GetValue<string>()).ToArray();
        var applied = await (await client.PostAsJsonAsync($"{Url}/{id}/tailoring/{proposal["id"]}/apply", new { accepted = all })).ReadJsonAsync();

        Assert.Equal(100, applied["keywordMatch"]!["after"]!.GetValue<int>());
        var tailored = await (await client.GetAsync($"/api/v1/resumes/{applied["tailoredResume"]!["id"]}")).ReadJsonAsync();
        Assert.Contains("Terraform", TailoringHelpers.Texts(TailoringHelpers.Section(tailored, "skills")["entries"]![0]!));
    }
}
