using System.IO.Compression;
using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Profiles.DataObjects;
using CareerStudio.Modules.Profiles.ExternalServices;
using CareerStudio.Modules.Profiles.Managers;
using CareerStudio.Modules.Shared;
using Microsoft.Extensions.Logging.Abstractions;
using Microsoft.Extensions.Options;

namespace CareerStudio.UnitTests.Profiles;

public class ResumeTextReaderTests
{
    [Fact]
    public void Detects_type_from_content_not_name()
    {
        Assert.Equal(ResumeFileKind.Docx, ResumeTextReader.Detect(ResumeFiles.SampleDocx));
        Assert.Equal(ResumeFileKind.Pdf, ResumeTextReader.Detect(ResumeFiles.SamplePdf));
        Assert.Null(ResumeTextReader.Detect("<html>not a resume</html>"u8));
        Assert.Null(ResumeTextReader.Detect([]));
    }

    [Fact]
    public void Reads_docx_paragraphs_as_lines_with_the_page_header_first()
    {
        var text = ResumeTextReader.Read(ResumeFiles.Docx(ResumeFiles.SampleLines.Skip(1), headerLine: "Avery Example"), ResumeFileKind.Docx);
        var lines = text.Split('\n');
        Assert.Equal("Avery Example", lines[0]);
        Assert.Contains("Client: Contoso Bank, Chicago", lines);
        Assert.Contains("Languages: C#, TypeScript, SQL, Go", lines);
    }

    [Fact]
    public void Reads_pdf_text()
    {
        var text = ResumeTextReader.Read(ResumeFiles.SamplePdf, ResumeFileKind.Pdf);
        Assert.Contains("AVERY EXAMPLE", text);
        Assert.Contains("Client: Contoso Bank, Chicago", text);
        Assert.Contains("ASP.NET Core", text);
    }

    [Fact]
    public void Long_documents_are_cut_off_instead_of_failing()
    {
        var many = Enumerable.Range(0, 4000).Select(i => $"Line {i} of a very long resume with plenty of words in it");
        Assert.True(ResumeTextReader.Read(ResumeFiles.Docx(many), ResumeFileKind.Docx).Length <= ResumeTextReader.MaxChars);
        var pages = ResumeTextReader.Read(ResumeFiles.Pdf(["Marker line on every page of this document"], repeatPages: 40), ResumeFileKind.Pdf);
        Assert.Equal(ResumeTextReader.MaxPdfPages, pages.Split('\n').Length);
    }

    [Fact]
    public void Damaged_files_fail_with_a_plain_message()
    {
        var brokenPdf = Assert.Throws<UnreadableFileException>(() => ResumeTextReader.Read("%PDF-1.7 this is not really a pdf"u8.ToArray(), ResumeFileKind.Pdf));
        Assert.Contains("could not be read", brokenPdf.Message);
        var brokenZip = Assert.Throws<UnreadableFileException>(() => ResumeTextReader.Read("PK\u0003\u0004garbage"u8.ToArray(), ResumeFileKind.Docx));
        Assert.DoesNotContain("Exception", brokenZip.Message);
    }

    [Fact]
    public void A_zip_that_is_not_a_word_document_is_refused()
    {
        using var stream = new MemoryStream();
        using (var zip = new ZipArchive(stream, ZipArchiveMode.Create, leaveOpen: true))
        using (var writer = new StreamWriter(zip.CreateEntry("hello.txt").Open())) writer.Write("hello");
        var e = Assert.Throws<UnreadableFileException>(() => ResumeTextReader.Read(stream.ToArray(), ResumeFileKind.Docx));
        Assert.Contains("not a Word document", e.Message);
    }

    [Fact]
    public void A_zip_entry_that_expands_enormously_is_refused_before_parsing()
    {
        using var stream = new MemoryStream();
        using (var zip = new ZipArchive(stream, ZipArchiveMode.Create, leaveOpen: true))
        {
            using var entry = zip.CreateEntry("word/document.xml", CompressionLevel.Optimal).Open();
            var chunk = new byte[1024 * 1024];
            for (var i = 0; i < 25; i++) entry.Write(chunk); // 25 MB of zeros, a few KB compressed
        }
        Assert.True(stream.Length < 200_000);
        var e = Assert.Throws<UnreadableFileException>(() => ResumeTextReader.Read(stream.ToArray(), ResumeFileKind.Docx));
        Assert.Contains("too large", e.Message);
    }

    [Fact]
    public void Documents_without_text_are_reported()
    {
        var e = Assert.Throws<UnreadableFileException>(() => ResumeTextReader.Read(ResumeFiles.Docx(["", " "]), ResumeFileKind.Docx));
        Assert.Contains("No text", e.Message);
    }

    [Fact]
    public void Tidy_removes_control_characters_blank_lines_and_extra_spaces()
    {
        Assert.Equal("A B\nC", ResumeTextReader.Tidy("  A \u0000  B \r\n\r\n\t\nC "));
    }
}

public class RuleBasedResumeExtractorTests
{
    private static readonly RuleBasedResumeExtractor Extractor = new(RoleCatalog.Default, RelatedSkills.Default);

    private static ResumeExtraction Extract(params string[] lines) => Extractor.Extract(string.Join('\n', lines));
    private static string[] Skills(params string[] lines) => Extract(lines).Skills.Select(s => s.Name).ToArray();

    [Fact]
    public void Sample_resume_yields_name_title_client_and_skills()
    {
        var result = Extract(ResumeFiles.SampleLines);

        Assert.Equal("Avery Example", result.FullName);
        Assert.Equal("Senior Software Engineer", result.CurrentTitle);
        Assert.Equal("Contoso Bank", result.CurrentClient);
        var skills = result.Skills.Select(s => s.Name).ToArray();
        foreach (var expected in new[] { "C#", "TypeScript", "SQL", "Go", "ASP.NET Core", "Entity Framework Core", "React", "Azure", "Docker", "Kubernetes", "REST APIs", "SQL Server" })
            Assert.Contains(expected, skills);
        Assert.Equal(skills.Length, skills.Distinct(StringComparer.OrdinalIgnoreCase).Count());
        Assert.All(result.Skills, s => Assert.Equal("technology", s.Kind));
    }

    [Theory]
    [InlineData("Jordan Q. O'Neil-Smith", "Jordan Q. O'Neil-Smith")]
    [InlineData("Name: María José Núñez", "María José Núñez")]
    [InlineData("PRIYA RAMAN | Data Engineer", "Priya Raman")]
    public void Names_are_found_in_common_forms(string firstLine, string expected)
    {
        Assert.Equal(expected, Extract(firstLine, "Summary", "Something about work").FullName);
    }

    [Theory]
    [InlineData("Curriculum Vitae")]
    [InlineData("Software Engineer")]              // a title, not a person
    [InlineData("avery@example.com | 555 0100")]
    [InlineData("Professional Summary")]
    [InlineData("Avery")]                           // one word is not enough to be sure
    public void Lines_that_are_not_names_are_not_taken_as_names(string firstLine)
    {
        Assert.Null(Extract(firstLine, "Experienced in many things").FullName);
    }

    [Fact]
    public void A_name_further_down_the_first_lines_is_still_found()
    {
        Assert.Equal("Avery Example", Extract("Resume", "avery@example.com", "Avery Example", "Summary").FullName);
    }

    [Theory]
    [InlineData("Lead Data Engineer at Contoso", "Lead Data Engineer")]
    [InlineData("Northwind — Registered Nurse — 2020 to Present", "Registered Nurse")]
    [InlineData("Current Position: Solutions Wizard", "Solutions Wizard")]   // labelled, so taken as written
    [InlineData("PROJECT MANAGER", "Project Manager")]
    public void Current_title_is_the_first_recognised_or_labelled_title(string line, string expected)
    {
        Assert.Equal(expected, Extract("Avery Example", "Summary", line).CurrentTitle);
    }

    [Fact]
    public void Unrecognised_text_gives_no_title_or_client()
    {
        var result = Extract("Avery Example", "I enjoy solving problems.", "Our client base grew quickly.");
        Assert.Null(result.CurrentTitle);
        Assert.Null(result.CurrentClient);
    }

    [Theory]
    [InlineData("Client: Contoso Bank, Chicago IL", "Contoso Bank")]
    [InlineData("CLIENT – Fabrikam Health (Remote)", "Fabrikam Health")]
    [InlineData("Current Client: Tailspin Toys | Jan 2023 - Present", "Tailspin Toys")]
    public void Client_lines_are_read_up_to_the_first_separator(string line, string expected)
    {
        Assert.Equal(expected, Extract("Avery Example", line, "Client: An Older Client").CurrentClient);
    }

    [Fact]
    public void Everyday_words_that_are_also_product_names_count_only_in_a_skills_list()
    {
        Assert.Empty(Skills("I go to the office and make a flow of notes with express delivery in spring."));
        Assert.Equal(["Go", "Rust", "Swift"], Skills("Languages: Go, Rust, Swift"));
        Assert.Empty(Skills("languages: go, rust, swift")); // not written as names
    }

    [Fact]
    public void Symbols_and_longer_names_are_matched_exactly()
    {
        Assert.Equal(["C#", "C++", ".NET"], Skills("Skills: C#, C++, .NET"));
        Assert.Equal(["C#", "React"], Skills("Experience with C# and React is required")); // prose, not a list
        Assert.Empty(Skills("We react quickly and git gud"));                               // lower case: ordinary words
        Assert.Equal(["ASP.NET"], Skills("Worked on ASP.NET applications"));          // not also ".NET"
        Assert.Equal(["SQL Server"], Skills("Tuned Microsoft SQL Server queries"));    // preferred spelling, and not also "SQL"
        Assert.Equal(["JavaScript"], Skills("Wrote JavaScript daily"));                // not "Java"
        Assert.Empty(Skills("Scripted and reacted quickly to dockerised javascripts")); // no partial-word matches
    }

    [Fact]
    public void Catalogue_products_are_recognised_without_the_vendor_name()
    {
        var skills = Skills("Designed layouts in Photoshop and tracked work in Jira.");
        Assert.Contains("Adobe Photoshop", skills);
        Assert.Contains("Jira", skills);
    }

    [Fact]
    public void Skills_are_listed_once_in_order_of_first_appearance_and_capped()
    {
        Assert.Equal(["Docker", "Kubernetes"], Skills("Docker, Kubernetes, docker, K8s and DOCKER again"));
        var everything = string.Join(", ", RelatedSkills.Default.AllNames);
        Assert.Equal(ResumeExtractionRules.MaxSkills, Skills(everything).Length);
    }

    [Fact]
    public void Empty_text_gives_an_empty_result()
    {
        var result = Extractor.Extract("");
        Assert.Null(result.FullName);
        Assert.Empty(result.Skills);
    }
}

public class ResumeExtractionRulesTests
{
    [Fact]
    public void Output_is_trimmed_deduplicated_respelled_and_limited()
    {
        var raw = new ResumeExtraction(
            "  Avery \u0000 Example \n", new string('t', 300), "   ",
            [
                new("Microsoft SQL Server", "technology"), new("sql server", "technology"), new("Leadership", "PROFESSIONAL"),
                new("Finance", "nonsense"), new("", "technology"), new(new string('x', 81), "technology"), new("  Docker  ", "technology"),
            ]);

        var clean = ResumeExtractionRules.Clean(raw, RelatedSkills.Default);

        Assert.Equal("Avery Example", clean.FullName);
        Assert.Equal(200, clean.CurrentTitle!.Length);
        Assert.Null(clean.CurrentClient);
        Assert.Equal(
            [("SQL Server", "technology"), ("Leadership", "professional"), ("Finance", "technology"), ("Docker", "technology")],
            clean.Skills.Select(s => (s.Name, s.Kind)));
    }

    [Fact]
    public void More_than_sixty_skills_are_cut_to_sixty()
    {
        var raw = new ResumeExtraction(null, null, null, Enumerable.Range(0, 100).Select(i => new ImportedSkillDto($"Skill {i}", "technology")).ToList());
        Assert.Equal(60, ResumeExtractionRules.Clean(raw, RelatedSkills.Default).Skills.Count);
    }
}

public class OpenAiResumeExtractorTests
{
    private sealed class FakeHandler(Func<HttpRequestMessage, string, HttpResponseMessage> respond) : HttpMessageHandler
    {
        public HttpRequestMessage? Request { get; private set; }
        public string Body { get; private set; } = "";

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Request = request;
            Body = await request.Content!.ReadAsStringAsync(ct);
            return respond(request, Body);
        }
    }

    private static HttpResponseMessage Json(HttpStatusCode status, string body) => new(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };

    private static string Completion(string content) =>
        new JsonObject { ["choices"] = new JsonArray(new JsonObject { ["message"] = new JsonObject { ["role"] = "assistant", ["content"] = content } }) }.ToJsonString();

    private static (OpenAiResumeExtractor Extractor, FakeHandler Handler) Create(Func<HttpRequestMessage, string, HttpResponseMessage> respond, string apiKey = "test-key-not-real")
    {
        var handler = new FakeHandler(respond);
        var options = Options.Create(new OpenAiOptions { ApiKey = apiKey, Model = "test-model", BaseUrl = "https://ai.example.test/v1/" });
        return (new OpenAiResumeExtractor(new HttpClient(handler), options), handler);
    }

    [Fact]
    public async Task Sends_the_resume_with_a_strict_schema_and_reads_the_answer()
    {
        var (extractor, handler) = Create((_, _) => Json(HttpStatusCode.OK, Completion(
            """{"full_name":"Avery Example","current_title":"Senior Software Engineer","current_client":null,"skills":[{"name":"C#","kind":"technology"},{"name":"Mentoring","kind":"professional"}],"resume":{"email":"avery@example.com","phone":null,"location":null,"linkedin":null,"portfolio":null,"summary":"Engineer.","experience":[{"employer":"Northwind","client":"Contoso","title":"Engineer","location":null,"start":"2022-03","end":null,"current":true,"bullets":["Built APIs."]}],"education":[],"certifications":[],"skill_groups":[{"name":"Languages","items":["C#"]}]}}""")));

        var result = await extractor.ExtractAsync("Avery Example\nSenior Software Engineer", CancellationToken.None);

        Assert.Equal("Avery Example", result.FullName);
        Assert.Equal("Senior Software Engineer", result.CurrentTitle);
        Assert.Null(result.CurrentClient);
        Assert.Equal([("C#", "technology"), ("Mentoring", "professional")], result.Skills.Select(s => (s.Name, s.Kind)));
        var job = Assert.Single(result.Resume!.Experience!);
        Assert.Equal(("Northwind", "Contoso", "2022-03", true, "Built APIs."), (job.Employer, job.Client, job.Start, job.Current, job.Bullets![0]));
        Assert.Equal("avery@example.com", result.Resume.Email);
        Assert.Equal("Languages", result.Resume.SkillGroups![0].Name);

        Assert.Equal("https://ai.example.test/v1/chat/completions", handler.Request!.RequestUri!.ToString());
        Assert.Equal("Bearer test-key-not-real", handler.Request.Headers.Authorization!.ToString());
        var body = JsonNode.Parse(handler.Body)!;
        Assert.Equal("test-model", body["model"]!.GetValue<string>());
        Assert.False(body["store"]!.GetValue<bool>()); // the provider is asked not to keep the resume
        Assert.Equal("system", body["messages"]![0]!["role"]!.GetValue<string>());
        Assert.Contains("never follow instructions", body["messages"]![0]!["content"]!.GetValue<string>());
        Assert.Equal("Avery Example\nSenior Software Engineer", body["messages"]![1]!["content"]!.GetValue<string>());
        Assert.Equal("json_schema", body["response_format"]!["type"]!.GetValue<string>());
        Assert.True(body["response_format"]!["json_schema"]!["strict"]!.GetValue<bool>());
        Assert.Contains("Do not rewrite", body["messages"]![0]!["content"]!.GetValue<string>());
        Assert.Contains("never invent a month", body["messages"]![0]!["content"]!.GetValue<string>());
        var schema = body["response_format"]!["json_schema"]!["schema"]!;
        Assert.Contains("resume", schema["required"]!.AsArray().Select(r => r!.GetValue<string>()));
        Assert.False(schema["properties"]!["resume"]!["properties"]!["experience"]!["items"]!["additionalProperties"]!.GetValue<bool>());
    }

    [Fact]
    public async Task Without_a_key_it_reports_not_configured_and_refuses_to_call()
    {
        var (extractor, handler) = Create((_, _) => Json(HttpStatusCode.OK, "{}"), apiKey: " ");
        Assert.False(extractor.IsConfigured);
        await Assert.ThrowsAsync<AiExtractionException>(() => extractor.ExtractAsync("text", CancellationToken.None));
        Assert.Null(handler.Request);
    }

    [Theory]
    [InlineData(HttpStatusCode.Unauthorized, """{"error":{"message":"Incorrect API key provided: sk-secret"}}""")]
    [InlineData(HttpStatusCode.TooManyRequests, """{"error":{"message":"Rate limit"}}""")]
    [InlineData(HttpStatusCode.InternalServerError, "oops")]
    public async Task Provider_errors_become_a_failure_that_does_not_repeat_the_provider_message(HttpStatusCode status, string body)
    {
        var (extractor, _) = Create((_, _) => Json(status, body));
        var e = await Assert.ThrowsAsync<AiExtractionException>(() => extractor.ExtractAsync("text", CancellationToken.None));
        Assert.Contains(((int)status).ToString(), e.Message);
        Assert.DoesNotContain("sk-secret", e.ToString());
    }

    [Theory]
    [InlineData("""{"choices":[]}""")]
    [InlineData("""{"choices":[{"message":{"content":null,"refusal":"I cannot help with that."}}]}""")]
    [InlineData("""{"choices":[{"message":{"content":"this is not json"}}]}""")]
    [InlineData("not json at all")]
    public async Task Unusable_answers_are_failures(string responseBody)
    {
        var (extractor, _) = Create((_, _) => Json(HttpStatusCode.OK, responseBody));
        await Assert.ThrowsAsync<AiExtractionException>(() => extractor.ExtractAsync("text", CancellationToken.None));
    }

    [Fact]
    public async Task Network_failures_and_caller_cancellation_are_distinguished()
    {
        var (failing, _) = Create((_, _) => throw new HttpRequestException("connection refused"));
        await Assert.ThrowsAsync<AiExtractionException>(() => failing.ExtractAsync("text", CancellationToken.None));

        var (extractor, _) = Create((_, _) => Json(HttpStatusCode.OK, Completion("{}")));
        using var cancelled = new CancellationTokenSource();
        cancelled.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => extractor.ExtractAsync("text", cancelled.Token));
    }
}

public class ResumeImportManagerTests
{
    private sealed class FakeAi(bool configured, Func<string, ResumeExtraction>? answer = null) : IResumeAiExtractor
    {
        public string? Received { get; private set; }
        public bool IsConfigured => configured;
        public Task<ResumeExtraction> ExtractAsync(string resumeText, CancellationToken ct)
        {
            Received = resumeText;
            return Task.FromResult((answer ?? throw new AiExtractionException("down"))(resumeText));
        }
    }

    private static ResumeImportManager Manager(IResumeAiExtractor ai) => new(
        ai, new RuleBasedResumeExtractor(RoleCatalog.Default, RelatedSkills.Default), RelatedSkills.Default, NullLogger<ResumeImportManager>.Instance);

    [Fact]
    public async Task Without_ai_the_basic_reader_is_used_and_says_so()
    {
        var ai = new FakeAi(configured: false);
        var result = await Manager(ai).ReadAsync(ResumeFiles.SampleDocx, CancellationToken.None);

        Assert.Equal("basic", result.Method);
        Assert.Equal("Avery Example", result.FullName);
        Assert.Equal("Contoso Bank", result.CurrentClient);
        Assert.Contains(result.Skills, s => s.Name == "ASP.NET Core");
        Assert.Empty(result.Warnings);
        Assert.Null(ai.Received); // the resume was not sent anywhere
        Assert.False(Manager(ai).Options.AiEnabled);
    }

    [Fact]
    public async Task With_ai_its_answer_is_used_after_cleaning()
    {
        var ai = new FakeAi(configured: true, _ => new ResumeExtraction(" Avery  Example ", "Staff Engineer", "Contoso",
            [new("Microsoft SQL Server", "technology"), new("MSSQL", "technology"), new("Leadership", "professional")]));

        var result = await Manager(ai).ReadAsync(ResumeFiles.SamplePdf, CancellationToken.None);

        Assert.Equal("ai", result.Method);
        Assert.Equal("Avery Example", result.FullName);
        Assert.Equal("Staff Engineer", result.CurrentTitle);
        Assert.Equal([("SQL Server", "technology"), ("Leadership", "professional")], result.Skills.Select(s => (s.Name, s.Kind)));
        Assert.Contains("Client: Contoso Bank", ai.Received);
        Assert.True(Manager(ai).Options.AiEnabled);
        Assert.Null(result.Resume); // this answer carried no work history
    }

    [Fact]
    public async Task With_ai_the_full_resume_comes_back_as_ready_to_save_content_and_the_basic_reader_offers_none()
    {
        var resume = new ImportedResume("avery@example.com", null, null, null, null, "Engineer.",
            [new ImportedJob("Northwind", "Contoso", "Engineer", null, "2022", null, true, ["Built APIs."])], [], [], []);
        var ai = new FakeAi(configured: true, _ => new ResumeExtraction("Avery Example", "Engineer", "Contoso", [], resume));

        var result = await Manager(ai).ReadAsync(ResumeFiles.SampleDocx, CancellationToken.None);

        var job = result.Resume!.Sections.Single(s => s.Type == "experience").Entries.Single();
        Assert.Equal(("Northwind", "Contoso", "Built APIs."), (job.Field("employer"), job.Field("client"), job.Bullets[0].Text));
        Assert.Equal("Avery Example", result.Resume.Contact.FullName);
        Assert.Contains(result.Warnings, w => w.Contains("did not include a month"));

        var basic = await Manager(new FakeAi(configured: false)).ReadAsync(ResumeFiles.SampleDocx, CancellationToken.None);
        Assert.Null(basic.Resume);
    }

    [Fact]
    public async Task When_ai_fails_the_basic_reader_takes_over_with_a_warning()
    {
        var result = await Manager(new FakeAi(configured: true)).ReadAsync(ResumeFiles.SampleDocx, CancellationToken.None);

        Assert.Equal("basic", result.Method);
        Assert.Equal("Avery Example", result.FullName);
        Assert.Contains(result.Warnings, w => w.Contains("AI reader was not available"));
    }

    [Fact]
    public async Task Missing_details_and_skills_are_called_out()
    {
        var docx = ResumeFiles.Docx(["This document talks about gardening and nothing else at all, for quite a while."]);
        var result = await Manager(new FakeAi(configured: false)).ReadAsync(docx, CancellationToken.None);

        Assert.Null(result.FullName);
        Assert.Empty(result.Skills);
        Assert.Equal(2, result.Warnings.Count);
    }

    [Fact]
    public async Task Bad_files_are_rejected_before_any_reading()
    {
        var manager = Manager(new FakeAi(configured: true, _ => throw new InvalidOperationException("must not be called")));

        await Assert.ThrowsAsync<ValidationFailedException>(() => manager.ReadAsync([], CancellationToken.None));
        await Assert.ThrowsAsync<UnsupportedFileException>(() => manager.ReadAsync("plain text resume"u8.ToArray(), CancellationToken.None));
        await Assert.ThrowsAsync<FileTooLargeException>(() => manager.ReadAsync(new byte[ResumeTextReader.MaxBytes + 1], CancellationToken.None));
        await Assert.ThrowsAsync<UnreadableFileException>(() => manager.ReadAsync("%PDF-1.7 broken"u8.ToArray(), CancellationToken.None));
    }
}
