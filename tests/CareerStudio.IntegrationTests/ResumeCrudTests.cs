using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.IntegrationTests;

[Collection(ApiCollection.Name)]
public class ResumeCrudTests(ApiFactory factory)
{
    [Fact]
    public async Task Create_returns_blank_draft_with_default_template_and_etag()
    {
        var client = await factory.NewUserClientAsync();

        var response = await client.PostAsJsonAsync("/api/v1/resumes", new { name = "  Senior Developer  ", targetRole = "Backend" });

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var body = await response.ReadJsonAsync();
        Assert.Equal($"/api/v1/resumes/{body["id"]}", response.Headers.Location?.ToString());
        Assert.False(string.IsNullOrEmpty(response.ETagOf()));
        Assert.Equal("Senior Developer", body["name"]!.GetValue<string>());
        Assert.Equal("draft", body["status"]!.GetValue<string>());
        Assert.Equal(1, body["revisionNo"]!.GetValue<int>());
        Assert.Equal(["summary", "skills", "experience", "education"],
            body["content"]!["sections"]!.AsArray().Select(s => s!["type"]!.GetValue<string>()));
        Assert.Equal("compact-ats", body["design"]!["templateId"]!.GetValue<string>());
        Assert.Equal(4, body["design"]!["sectionOrder"]!.AsArray().Count);
        // A new resume has no name yet: reported as an issue, not a failure.
        Assert.Contains(body["issues"]!.AsArray(), i => i!["code"]!.GetValue<string>() == "contact.name_required");
    }

    [Fact]
    public async Task Create_defaults_the_name_and_uses_the_chosen_template()
    {
        var client = await factory.NewUserClientAsync();
        var response = await client.PostAsJsonAsync("/api/v1/resumes", new { templateKey = "classic-ats" });
        var body = await response.ReadJsonAsync();
        Assert.Equal("Untitled resume", body["name"]!.GetValue<string>());
        Assert.Equal("classic-ats", body["design"]!["templateId"]!.GetValue<string>());
        Assert.Equal(11, body["design"]!["bodyPt"]!.GetValue<double>());
    }

    [Theory]
    [InlineData("""{"name":"   "}""", "name")]
    [InlineData("""{"name":"ok","templateKey":"nope"}""", "templateKey")]
    public async Task Create_rejects_invalid_input_with_422(string json, string errorPath)
    {
        var client = await factory.NewUserClientAsync();
        var response = await client.PostAsync("/api/v1/resumes", new StringContent(json, System.Text.Encoding.UTF8, "application/json"));
        await response.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        Assert.NotNull((await response.ReadJsonAsync())["errors"]![errorPath]);
    }

    [Fact]
    public async Task Create_with_same_idempotency_key_returns_the_original_resume()
    {
        var client = await factory.NewUserClientAsync();
        var key = Guid.NewGuid().ToString();

        async Task<HttpResponseMessage> Post()
        {
            var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/resumes") { Content = JsonContent.Create(new { name = "Once" }) };
            request.Headers.Add("Idempotency-Key", key);
            return await client.SendAsync(request);
        }

        var first = await Post();
        var second = await Post();

        Assert.Equal(HttpStatusCode.Created, first.StatusCode);
        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        Assert.Equal((await first.ReadJsonAsync())["id"]!.ToString(), (await second.ReadJsonAsync())["id"]!.ToString());
    }

    [Fact]
    public async Task Double_click_create_does_not_create_duplicates()
    {
        var client = await factory.NewUserClientAsync();
        var key = Guid.NewGuid().ToString();

        var responses = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ =>
        {
            var request = new HttpRequestMessage(HttpMethod.Post, "/api/v1/resumes") { Content = JsonContent.Create(new { name = "Race" }) };
            request.Headers.Add("Idempotency-Key", key);
            return client.SendAsync(request);
        }));

        Assert.All(responses, r => Assert.True(r.IsSuccessStatusCode, r.StatusCode.ToString()));
        var ids = new HashSet<string>();
        foreach (var r in responses) ids.Add((await r.ReadJsonAsync())["id"]!.ToString());
        Assert.Single(ids);

        var list = await (await client.GetAsync("/api/v1/resumes")).ReadJsonAsync();
        Assert.Equal(1, list["total"]!.GetValue<int>());
    }

    [Fact]
    public async Task Get_returns_current_revision_with_etag()
    {
        var client = await factory.NewUserClientAsync();
        var (created, etag) = await client.CreateResumeAsync();

        var response = await client.GetAsync($"/api/v1/resumes/{created["id"]}");

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(etag, response.ETagOf());
        Assert.Equal(created["revisionId"]!.ToString(), (await response.ReadJsonAsync())["revisionId"]!.ToString());
    }

    [Fact]
    public async Task List_supports_search_sort_status_and_paging()
    {
        var client = await factory.NewUserClientAsync();
        await client.CreateResumeAsync("Zeta Engineer");
        await client.CreateResumeAsync("Alpha Analyst", targetRole: "Data Platform");
        var (archived, _) = await client.CreateResumeAsync("Archived one");
        await client.PostAsync($"/api/v1/resumes/{archived["id"]}/archive", null);

        async Task<JsonObject> List(string query) => await (await client.GetAsync("/api/v1/resumes" + query)).ReadJsonAsync();
        static string[] Names(JsonObject list) => list["items"]!.AsArray().Select(i => i!["name"]!.GetValue<string>()).ToArray();

        // default: active only, most recently updated first
        Assert.Equal(["Alpha Analyst", "Zeta Engineer"], Names(await List("")));
        Assert.Equal(["Alpha Analyst", "Zeta Engineer"], Names(await List("?sort=name")));
        Assert.Equal(["Zeta Engineer"], Names(await List("?search=zeta")));
        Assert.Equal(["Alpha Analyst"], Names(await List("?search=platform")));        // matches target role
        Assert.Empty(Names(await List("?search=100%25")));                              // wildcard characters are literal
        Assert.Equal(["Archived one"], Names(await List("?status=archived")));

        var page2 = await List("?sort=name&page=2&pageSize=1");
        Assert.Equal(["Zeta Engineer"], Names(page2));
        Assert.Equal(2, page2["total"]!.GetValue<int>());

        var item = (await List("?search=alpha"))["items"]![0]!;
        Assert.Equal("Data Platform", item["targetRole"]!.GetValue<string>());
        Assert.NotNull(item["etag"]);
        Assert.Null(item["latestExport"]);
        Assert.Null(item["content"]); // summaries never carry resume content
    }

    [Fact]
    public async Task Rename_requires_a_current_etag()
    {
        var client = await factory.NewUserClientAsync();
        var (created, etag) = await client.CreateResumeAsync("Before");
        var url = $"/api/v1/resumes/{created["id"]}";

        await (await client.SendJsonAsync(HttpMethod.Patch, url, new { name = "After" }))
            .AssertProblemAsync((HttpStatusCode)428, "if_match_required");

        var ok = await client.SendJsonAsync(HttpMethod.Patch, url, new { name = "After", targetRole = "Lead" }, etag);
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        Assert.NotEqual(etag, ok.ETagOf());
        var body = await ok.ReadJsonAsync();
        Assert.Equal("After", body["name"]!.GetValue<string>());
        Assert.Equal(1, body["revisionNo"]!.GetValue<int>()); // rename does not create a revision

        await (await client.SendJsonAsync(HttpMethod.Patch, url, new { name = "Stale" }, etag))
            .AssertProblemAsync(HttpStatusCode.PreconditionFailed, "stale_etag");
        await (await client.SendJsonAsync(HttpMethod.Patch, url, new { name = "" }, ok.ETagOf()))
            .AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
    }

    [Fact]
    public async Task Duplicate_creates_a_new_resume_and_leaves_the_source_unchanged()
    {
        var client = await factory.NewUserClientAsync();
        var (source, etag) = await client.CreateResumeAsync("Original", targetRole: "Architect");
        source["content"]!["contact"]!["fullName"] = "Avery Example";
        var saved = await client.PutResumeAsync(source, etag);
        Assert.Equal(HttpStatusCode.OK, saved.StatusCode);

        var response = await client.SendJsonAsync(HttpMethod.Post, $"/api/v1/resumes/{source["id"]}/duplicate", null);

        Assert.Equal(HttpStatusCode.Created, response.StatusCode);
        var copy = await response.ReadJsonAsync();
        Assert.NotEqual(source["id"]!.ToString(), copy["id"]!.ToString());
        Assert.Equal("Original (copy)", copy["name"]!.GetValue<string>());
        Assert.Equal("Architect", copy["targetRole"]!.GetValue<string>());
        Assert.Equal(1, copy["revisionNo"]!.GetValue<int>());
        Assert.Equal("Avery Example", copy["content"]!["contact"]!["fullName"]!.GetValue<string>());

        var sourceAfter = await client.GetAsync($"/api/v1/resumes/{source["id"]}");
        Assert.Equal(saved.ETagOf(), sourceAfter.ETagOf());
        Assert.Equal("Original", (await sourceAfter.ReadJsonAsync())["name"]!.GetValue<string>());
    }

    [Fact]
    public async Task Archive_and_restore_are_reversible_and_idempotent()
    {
        var client = await factory.NewUserClientAsync();
        var (created, _) = await client.CreateResumeAsync();
        var url = $"/api/v1/resumes/{created["id"]}";

        for (var i = 0; i < 2; i++)
        {
            var archived = await client.PostAsync($"{url}/archive", null);
            Assert.Equal("archived", (await archived.ReadJsonAsync())["status"]!.GetValue<string>());
        }
        Assert.Equal(0, (await (await client.GetAsync("/api/v1/resumes")).ReadJsonAsync())["total"]!.GetValue<int>());

        var restored = await client.PostAsync($"{url}/restore", null);
        Assert.Equal("draft", (await restored.ReadJsonAsync())["status"]!.GetValue<string>());
        Assert.Equal(1, (await (await client.GetAsync("/api/v1/resumes")).ReadJsonAsync())["total"]!.GetValue<int>());
    }

    [Fact]
    public async Task An_active_resume_is_deleted_only_when_the_caller_says_it_was_confirmed_and_only_by_its_owner()
    {
        var client = await factory.NewUserClientAsync();
        var other = await factory.NewUserClientAsync();
        var (created, _) = await client.CreateResumeAsync();
        var id = Guid.Parse(created["id"]!.GetValue<string>());
        var url = $"/api/v1/resumes/{id}";

        await (await client.DeleteAsync(url)).AssertProblemAsync(HttpStatusCode.Conflict, "not_archived");
        await (await other.DeleteAsync($"{url}?active=true")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync(url)).StatusCode);

        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"{url}?active=true")).StatusCode);
        await (await client.GetAsync(url)).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        Assert.Equal(0, await factory.WithDbAsync(db => db.ResumeRevisions.CountAsync(r => r.ResumeId == id)));
    }

    [Fact]
    public async Task Permanent_delete_requires_archiving_first_and_removes_all_rows()
    {
        var client = await factory.NewUserClientAsync();
        var (created, etag) = await client.CreateResumeAsync();
        var id = Guid.Parse(created["id"]!.GetValue<string>());
        var url = $"/api/v1/resumes/{id}";
        created["content"]!["contact"]!["fullName"] = "Avery Example";
        await client.PutResumeAsync(created, etag); // second revision

        await (await client.DeleteAsync(url)).AssertProblemAsync(HttpStatusCode.Conflict, "not_archived");

        await client.PostAsync($"{url}/archive", null);
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync(url)).StatusCode);
        await (await client.GetAsync(url)).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");

        Assert.Equal(0, await factory.WithDbAsync(db => db.ResumeRevisions.CountAsync(r => r.ResumeId == id)));
    }

    [Fact]
    public async Task Revisions_are_listed_newest_first()
    {
        var client = await factory.NewUserClientAsync();
        var (created, etag) = await client.CreateResumeAsync();
        created["content"]!["contact"]!["fullName"] = "Avery Example";
        await client.PutResumeAsync(created, etag);

        var body = await (await client.GetAsync($"/api/v1/resumes/{created["id"]}/revisions")).ReadJsonAsync();
        Assert.Equal([2, 1], body["items"]!.AsArray().Select(r => r!["revisionNo"]!.GetValue<int>()));
    }

    [Fact]
    public async Task Only_so_many_earlier_versions_are_kept_and_the_oldest_go_first()
    {
        var client = await factory.NewUserClientAsync();
        var (resume, etag) = await client.CreateResumeAsync();
        const int extra = 5;
        for (var i = 0; i < CareerStudio.Modules.Resumes.Managers.ResumeManager.MaxRevisions + extra; i++)
        {
            resume["content"]!["contact"]!["fullName"] = $"Avery Example {i}";
            var saved = await client.PutResumeAsync(resume, etag);
            Assert.Equal(HttpStatusCode.OK, saved.StatusCode);
            etag = saved.ETagOf();
        }

        var versions = (await (await client.GetAsync($"/api/v1/resumes/{resume["id"]}/revisions")).ReadJsonAsync())["items"]!.AsArray().Select(v => v!["revisionNo"]!.GetValue<int>()).ToList();
        var newest = CareerStudio.Modules.Resumes.Managers.ResumeManager.MaxRevisions + extra + 1;
        Assert.Equal(newest, versions[0]);
        Assert.InRange(versions.Count, CareerStudio.Modules.Resumes.Managers.ResumeManager.MaxRevisions, CareerStudio.Modules.Resumes.Managers.ResumeManager.MaxRevisions + 1);
        Assert.DoesNotContain(1, versions);
        // The resume itself is as it was last saved.
        Assert.Equal($"Avery Example {CareerStudio.Modules.Resumes.Managers.ResumeManager.MaxRevisions + extra - 1}",
            (await (await client.GetAsync($"/api/v1/resumes/{resume["id"]}")).ReadJsonAsync())["content"]!["contact"]!["fullName"]!.GetValue<string>());
    }

    [Fact]
    public async Task An_account_can_keep_only_so_many_resumes()
    {
        var client = await factory.NewUserClientAsync();
        for (var i = 0; i < CareerStudio.Modules.Resumes.Managers.ResumeManager.MaxResumes; i++) await client.CreateResumeAsync($"Resume {i}");

        var refused = await client.SendJsonAsync(HttpMethod.Post, "/api/v1/resumes", new { name = "One too many" });
        await refused.AssertProblemAsync(HttpStatusCode.Conflict, "limit_reached");
    }

    [Fact]
    public async Task An_earlier_version_can_be_read_in_full_and_only_from_its_own_resume()
    {
        var client = await factory.NewUserClientAsync();
        var (created, etag) = await client.CreateResumeAsync();
        var firstRevision = created["revisionId"]!.GetValue<string>();
        created["content"]!["contact"]!["fullName"] = "Avery Example";
        await client.PutResumeAsync(created, etag);
        var url = $"/api/v1/resumes/{created["id"]}/revisions";

        var first = await (await client.GetAsync($"{url}/{firstRevision}")).ReadJsonAsync();
        Assert.Equal(1, first["revisionNo"]!.GetValue<int>());
        Assert.NotEqual("Avery Example", first["content"]!["contact"]!["fullName"]?.GetValue<string>());
        Assert.NotNull(first["design"]!["sectionOrder"]);

        var latestId = (await (await client.GetAsync(url)).ReadJsonAsync())["items"]![0]!["id"]!.GetValue<string>();
        var latest = await (await client.GetAsync($"{url}/{latestId}")).ReadJsonAsync();
        Assert.Equal("Avery Example", latest["content"]!["contact"]!["fullName"]!.GetValue<string>());

        // A version of another of the person's own resumes is not this resume's.
        var (other, _) = await client.CreateResumeAsync("Another");
        await (await client.GetAsync($"/api/v1/resumes/{other["id"]}/revisions/{firstRevision}")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        await (await client.GetAsync($"{url}/{Guid.NewGuid()}")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task Templates_lists_both_built_in_templates()
    {
        var client = await factory.NewUserClientAsync();
        var body = await (await client.GetAsync("/api/v1/templates")).ReadJsonAsync();
        var keys = body["items"]!.AsArray().Select(t => t!["key"]!.GetValue<string>()).ToArray();
        Assert.Equal(["classic-ats", "compact-ats"], keys.Order());
        Assert.All(body["items"]!.AsArray(), t => Assert.NotNull(t!["defaults"]!["fontFamily"]));
    }
}
