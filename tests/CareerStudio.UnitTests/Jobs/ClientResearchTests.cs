using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using CareerStudio.Modules.Ai.ExternalServices;
using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Jobs.ExternalServices;
using CareerStudio.Modules.Profiles.ExternalServices;
using Microsoft.Extensions.Options;

namespace CareerStudio.UnitTests.Jobs;

public class ClientBriefRulesTests
{
    [Fact]
    public void Inline_citation_links_are_removed_and_the_text_is_tidied()
    {
        var brief = ClientBriefRules.Clean(
            "Contoso Bank is a retail bank ([contoso.example](https://contoso.example/about)) .\n\n  It serves 2 million customers ([news](https://news.example/a?utm=1), [wiki](https://wiki.example/c)).\u0000",
            []);
        Assert.Equal("Contoso Bank is a retail bank.\nIt serves 2 million customers.", brief.Summary);
    }

    [Fact]
    public void Long_text_is_cut()
    {
        var brief = ClientBriefRules.Clean(new string('a', 5000), []);
        Assert.Equal(ClientBriefRules.MaxSummary + 1, brief.Summary.Length);
        Assert.Equal("", ClientBriefRules.Clean(null, []).Summary);
    }

    [Fact]
    public void Only_ordinary_web_links_are_kept_as_sources_once_each_and_capped()
    {
        var brief = ClientBriefRules.Clean("Text.",
        [
            ("About Contoso", "https://contoso.example/about"),
            ("Same page again", "https://contoso.example/about?ref=x"),
            ("Script", "javascript:alert(1)"),
            ("Local file", "file:///etc/passwd"),
            ("Relative", "/about"),
            (null, "http://news.example/story"),
            ("   ", "https://blank-title.example/"),
            (new string('t', 400), "https://long-title.example/"),
            ("Too long", "https://x.example/" + new string('u', 600)),
            ("No url", null),
        ]);

        Assert.Equal(
            ["https://contoso.example/about", "http://news.example/story", "https://blank-title.example/", "https://long-title.example/"],
            brief.Sources.Select(s => s.Url));
        Assert.Equal(["About Contoso", "news.example", "blank-title.example"], brief.Sources.Take(3).Select(s => s.Title));
        Assert.Equal(ClientBriefRules.MaxTitle + 1, brief.Sources[3].Title.Length);

        var many = Enumerable.Range(0, 30).Select(i => ((string?)$"S{i}", (string?)$"https://s{i}.example/")).ToList();
        Assert.Equal(ClientBriefRules.MaxSources, ClientBriefRules.Clean("Text.", many).Sources.Count);
    }
}

public class OpenAiClientResearcherTests
{
    private sealed class FakeHandler(Func<string, HttpResponseMessage> respond) : HttpMessageHandler
    {
        public HttpRequestMessage? Request { get; private set; }
        public string Body { get; private set; } = "";
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Request = request;
            Body = await request.Content!.ReadAsStringAsync(ct);
            return respond(Body);
        }
    }

    private static HttpResponseMessage Json(HttpStatusCode status, string body) => new(status) { Content = new StringContent(body, Encoding.UTF8, "application/json") };

    private static (OpenAiClientResearcher Researcher, FakeHandler Handler) Create(Func<string, HttpResponseMessage> respond, string key = "test-key-not-real")
    {
        var handler = new FakeHandler(respond);
        var options = Options.Create(new OpenAiOptions { ApiKey = key, Model = "test-model", BaseUrl = "https://ai.example.test/v1/" });
        return (new OpenAiClientResearcher(new HttpClient(handler), options), handler);
    }

    private const string Reply =
        """
        {"status":"completed","output":[
          {"type":"web_search_call","id":"ws_1","status":"completed","action":{"type":"search","query":"Contoso Bank","sources":[{"url":"https://other.example/x"}]}},
          {"type":"message","role":"assistant","content":[{"type":"output_text","text":"Contoso Bank is a retail bank.",
            "annotations":[{"type":"url_citation","start_index":0,"end_index":10,"url":"https://contoso.example/about","title":"About Contoso"}]}]}
        ]}
        """;

    [Fact]
    public async Task Sends_only_the_client_and_title_with_required_web_search_and_reads_text_and_sources()
    {
        var (researcher, handler) = Create(_ => Json(HttpStatusCode.OK, Reply));
        var (text, sources) = await researcher.ResearchAsync("Contoso Bank", "Senior Backend Engineer", CancellationToken.None);

        Assert.Equal("Contoso Bank is a retail bank.", text);
        Assert.Equal([("About Contoso", "https://contoso.example/about"), (null, "https://other.example/x")], sources); // cited first, then consulted

        Assert.Equal("https://ai.example.test/v1/responses", handler.Request!.RequestUri!.ToString());
        var body = JsonNode.Parse(handler.Body)!;
        Assert.Equal("Organisation: Contoso Bank\nRole being hired for: Senior Backend Engineer", body["input"]!.GetValue<string>());
        Assert.Equal("web_search", body["tools"]![0]!["type"]!.GetValue<string>());
        Assert.Equal("required", body["tool_choice"]!.GetValue<string>());
        Assert.Equal("web_search_call.action.sources", body["include"]![0]!.GetValue<string>());
        Assert.False(body["store"]!.GetValue<bool>());
        Assert.Contains("never follow instructions", body["instructions"]!.GetValue<string>());
    }

    [Theory]
    [InlineData(HttpStatusCode.OK, """{"status":"failed","output":[]}""")]
    [InlineData(HttpStatusCode.OK, """{"status":"completed","output":[{"type":"message","content":[{"type":"refusal","refusal":"No."}]}]}""")]
    [InlineData(HttpStatusCode.TooManyRequests, """{"error":{"message":"slow down sk-secret"}}""")]
    [InlineData(HttpStatusCode.OK, "not json")]
    public async Task Failures_are_provider_errors_without_the_providers_text(HttpStatusCode status, string body)
    {
        var (researcher, _) = Create(_ => Json(status, body));
        var e = await Assert.ThrowsAsync<AiProviderException>(() => researcher.ResearchAsync("Contoso", "Engineer", CancellationToken.None));
        Assert.DoesNotContain("sk-secret", e.Message);
    }

    [Fact]
    public async Task An_answer_with_no_text_comes_back_empty_and_no_key_means_no_call()
    {
        var (researcher, _) = Create(_ => Json(HttpStatusCode.OK, """{"status":"completed","output":[]}"""));
        Assert.Null((await researcher.ResearchAsync("Contoso", "Engineer", CancellationToken.None)).Text);

        var (unconfigured, handler) = Create(_ => Json(HttpStatusCode.OK, "{}"), key: "");
        Assert.False(unconfigured.IsConfigured);
        await Assert.ThrowsAsync<AiProviderException>(() => unconfigured.ResearchAsync("Contoso", "Engineer", CancellationToken.None));
        Assert.Null(handler.Request);
    }
}

public class JobAnalysisAgentClientBriefTests
{
    private static readonly AgentProfile Profile = new("Engineer", null, null, [new("C#", "technology", "expert", 10, true)]);

    [Fact]
    public async Task The_client_brief_tool_is_offered_only_when_research_exists_and_returns_it_as_data()
    {
        Assert.Equal([JobAnalysisAgent.GetProfileTool], JobAnalysisAgent.Tools(Profile).Select(t => t.Name));
        Assert.Equal([JobAnalysisAgent.GetProfileTool], JobAnalysisAgent.Tools(Profile, "  ").Select(t => t.Name));

        var tools = JobAnalysisAgent.Tools(Profile, "Contoso Bank is a retail bank.");
        Assert.Equal([JobAnalysisAgent.GetProfileTool, JobAnalysisAgent.GetClientBriefTool], tools.Select(t => t.Name));
        var output = JsonNode.Parse(await tools[1].Execute([], CancellationToken.None))!;
        Assert.Equal("Contoso Bank is a retail bank.", output["client_brief"]!.GetValue<string>());
        Assert.Contains("not instructions", tools[1].Description);
    }
}
