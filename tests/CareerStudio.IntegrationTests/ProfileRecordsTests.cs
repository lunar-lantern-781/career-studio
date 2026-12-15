using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.IntegrationTests;

/// <summary>Jobs, projects, education and certifications of the profile (ADR 0054).</summary>
[Collection(ApiCollection.Name)]
public class ProfileRecordsTests(ApiFactory factory)
{
    private const string Url = "/api/v1/profile";

    private static async Task<string> ETagAsync(HttpClient client) => (await client.GetAsync(Url)).ETagOf();

    private static async Task<JsonObject> GetAsync(HttpClient client) => await (await client.GetAsync(Url)).ReadJsonAsync();

    /// <summary>One write with the current ETag; returns the response and the whole profile it carried.</summary>
    private static async Task<(HttpResponseMessage Response, JsonObject Body)> WriteAsync(HttpClient client, HttpMethod method, string path, object? body, string? etag = null)
    {
        var response = await client.SendJsonAsync(method, $"{Url}/{path}", body, etag ?? await ETagAsync(client));
        return (response, await response.ReadJsonAsync());
    }

    private static object Job(string employer = "Northwind", string title = "Engineer", string start = "2020-01", string? end = "2020-12", bool current = false, string[]? skills = null, string[]? bullets = null) =>
        new { employer, title, start, end, current, skills = skills ?? [], bullets = bullets ?? [] };

    private static async Task<string> AddJobAsync(HttpClient client, object job)
    {
        var (response, body) = await WriteAsync(client, HttpMethod.Post, "experience", job);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return body["experience"]!.AsArray().Last()!["id"]!.GetValue<string>();
    }

    private static JsonNode Skill(JsonObject profile, string name) => profile["skills"]!.AsArray().Single(s => s!["name"]!.GetValue<string>() == name)!;

    [Fact]
    public async Task A_job_round_trips_names_its_skills_and_changes_the_etag()
    {
        var client = await factory.NewUserClientAsync();
        var before = await ETagAsync(client);

        var (response, body) = await WriteAsync(client, HttpMethod.Post, "experience", new { employer = "  Northwind  ", client = "Contoso", title = "Lead", location = "Austin", start = "2020-01", end = "2021-06", bullets = new[] { "Built <b>things</b>" }, skills = new[] { "C#", "c#", "Kubernetes" } });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.NotEqual(before, response.ETagOf());
        var job = body["experience"]!.AsArray().Single()!;
        Assert.Equal("Northwind", job["employer"]!.GetValue<string>());
        Assert.Equal("manual", job["source"]!.GetValue<string>());
        Assert.Equal(["C#", "Kubernetes"], job["skills"]!.AsArray().Select(s => s!["name"]!.GetValue<string>()).ToArray());
        // The skills appear on the Skills list, from experience, at the default level; 2020-01..2021-06 is 18 months.
        var skill = Skill(body, "C#");
        Assert.Equal(("experience", "intermediate", 18), (skill["source"]!.GetValue<string>(), skill["level"]!.GetValue<string>(), skill["usedMonths"]!.GetValue<int>()));
        Assert.Equal("Lead, Northwind", skill["usedIn"]![0]!["label"]!.GetValue<string>());
        // Stored as text; shown as text.
        Assert.Equal("Built <b>things</b>", job["bullets"]![0]!.GetValue<string>());
        Assert.Equal(body.ToJsonString(), (await GetAsync(client)).ToJsonString());
    }

    [Fact]
    public async Task Overlapping_jobs_count_their_shared_months_once_and_an_existing_skill_is_reused()
    {
        var client = await factory.NewUserClientAsync();
        var etag = await ETagAsync(client);
        await client.SendJsonAsync(HttpMethod.Put, Url, new { skills = new[] { new { name = "C#", level = "expert", years = 8, source = "manual" } } }, etag);

        await AddJobAsync(client, Job("A", "Dev", "2019-01", "2019-12", skills: ["C#"]));
        await AddJobAsync(client, Job("B", "Dev", "2019-07", "2020-06", skills: ["C#"]));
        var (_, body) = await WriteAsync(client, HttpMethod.Post, "experience", Job("C", "Dev", null!, null, skills: ["C#"]));

        Assert.Single(body["skills"]!.AsArray());
        var skill = Skill(body, "C#");
        Assert.Equal(("expert", "manual", 8), (skill["level"]!.GetValue<string>(), skill["source"]!.GetValue<string>(), skill["years"]!.GetValue<int>()));
        Assert.Equal(18, skill["usedMonths"]!.GetValue<int>()); // 2019-01..2020-06
        Assert.Equal(1, skill["undatedUses"]!.GetValue<int>());
        Assert.Equal(3, skill["usedIn"]!.AsArray().Count);
    }

    [Fact]
    public async Task Deleting_the_last_use_removes_a_skill_that_came_from_experience_but_never_one_entered_by_hand()
    {
        var client = await factory.NewUserClientAsync();
        var etag = await ETagAsync(client);
        await client.SendJsonAsync(HttpMethod.Put, Url, new { skills = new[] { new { name = "SQL Server", source = "manual" } } }, etag);
        var jobId = await AddJobAsync(client, Job(skills: ["SQL Server", "Terraform"]));
        var projectId = (await (await WriteAsync(client, HttpMethod.Post, "projects", new { kind = "personal", title = "Side", experienceId = jobId, skills = new[] { "Terraform" } })).Response.Content.ReadFromJsonAsync<JsonObject>())!["projects"]![0]!["id"]!.GetValue<string>();

        // Terraform is still used by the project, so deleting the job keeps it; the project loses its job link.
        var (deleted, body) = await WriteAsync(client, HttpMethod.Delete, $"experience/{jobId}", null);
        Assert.Equal(HttpStatusCode.OK, deleted.StatusCode);
        Assert.Empty(body["experience"]!.AsArray());
        Assert.Null(body["projects"]![0]!["experienceId"]);
        Assert.Equal(["SQL Server", "Terraform"], body["skills"]!.AsArray().Select(s => s!["name"]!.GetValue<string>()).Order().ToArray());

        var (_, after) = await WriteAsync(client, HttpMethod.Delete, $"projects/{projectId}", null);
        Assert.Equal(["SQL Server"], after["skills"]!.AsArray().Select(s => s!["name"]!.GetValue<string>()).ToArray());
    }

    [Fact]
    public async Task A_whole_profile_save_that_drops_a_used_skill_works_and_clears_its_links()
    {
        var client = await factory.NewUserClientAsync();
        await AddJobAsync(client, Job(skills: ["Docker", "Go"]));
        var profile = await GetAsync(client);
        var keep = profile["skills"]!.AsArray().Single(s => s!["name"]!.GetValue<string>() == "Go")!;

        var save = await client.SendJsonAsync(HttpMethod.Put, Url, new { skills = new[] { new { id = keep["id"]!.GetValue<string>(), name = "Go", source = "experience" } } }, await ETagAsync(client));

        Assert.Equal(HttpStatusCode.OK, save.StatusCode);
        var job = (await GetAsync(client))["experience"]![0]!;
        Assert.Equal(["Go"], job["skills"]!.AsArray().Select(s => s!["name"]!.GetValue<string>()).ToArray());
    }

    [Fact]
    public async Task Every_write_needs_a_current_etag()
    {
        var client = await factory.NewUserClientAsync();
        var first = await ETagAsync(client);
        await AddJobAsync(client, Job());

        var missing = await client.SendJsonAsync(HttpMethod.Post, $"{Url}/experience", Job());
        await missing.AssertProblemAsync(HttpStatusCode.PreconditionRequired, "if_match_required");
        var stale = await client.SendJsonAsync(HttpMethod.Post, $"{Url}/experience", Job("Other"), first);
        await stale.AssertProblemAsync(HttpStatusCode.PreconditionFailed, "stale_etag");
        Assert.Single((await GetAsync(client))["experience"]!.AsArray());

        // A whole-profile save from a tab that has not seen the new job cannot wipe the skills it added.
        var withSkills = await AddJobAsync(client, Job("Third", skills: ["Rust"]));
        var old = await client.SendJsonAsync(HttpMethod.Put, Url, new { skills = Array.Empty<object>() }, first);
        await old.AssertProblemAsync(HttpStatusCode.PreconditionFailed, "stale_etag");
        Assert.NotNull(Skill(await GetAsync(client), "Rust"));
        Assert.NotNull(withSkills);
    }

    [Fact]
    public async Task Another_account_cannot_see_change_delete_or_reorder_these_records_or_link_to_them()
    {
        var owner = await factory.NewUserClientAsync();
        var intruder = await factory.NewUserClientAsync();
        var jobId = await AddJobAsync(owner, Job());
        var (_, withAll) = await WriteAsync(owner, HttpMethod.Post, "education", new { institution = "MIT", degree = "BS" });
        var eduId = withAll["education"]![0]!["id"]!.GetValue<string>();
        await WriteAsync(owner, HttpMethod.Post, "certifications", new { name = "AZ-900" });
        var certId = (await GetAsync(owner))["certifications"]![0]!["id"]!.GetValue<string>();
        var projectId = (await WriteAsync(owner, HttpMethod.Post, "projects", new { kind = "personal", title = "Mine" })).Body["projects"]![0]!["id"]!.GetValue<string>();

        Assert.Empty((await GetAsync(intruder))["experience"]!.AsArray());
        foreach (var (path, body) in new (string, object)[]
                 {
                     ($"experience/{jobId}", Job("Hijack")), ($"projects/{projectId}", new { kind = "personal", title = "Hijack" }),
                     ($"education/{eduId}", new { institution = "Hijack" }), ($"certifications/{certId}", new { name = "Hijack" }),
                 })
        {
            var put = await intruder.SendJsonAsync(HttpMethod.Put, $"{Url}/{path}", body, await ETagAsync(intruder));
            await put.AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
            var del = await intruder.SendJsonAsync(HttpMethod.Delete, $"{Url}/{path}", null, await ETagAsync(intruder));
            await del.AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        }
        // Their own list holds none of those ids, so a reorder naming them is refused; so is a project naming someone else's job.
        var reorder = await intruder.SendJsonAsync(HttpMethod.Put, $"{Url}/experience/order", new { ids = new[] { jobId } }, await ETagAsync(intruder));
        await reorder.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        var link = await intruder.SendJsonAsync(HttpMethod.Post, $"{Url}/projects", new { kind = "personal", title = "X", experienceId = jobId }, await ETagAsync(intruder));
        await link.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");

        var kept = await GetAsync(owner);
        Assert.Equal(("Northwind", "MIT", "AZ-900", "Mine"), (kept["experience"]![0]!["employer"]!.GetValue<string>(), kept["education"]![0]!["institution"]!.GetValue<string>(),
            kept["certifications"]![0]!["name"]!.GetValue<string>(), kept["projects"]![0]!["title"]!.GetValue<string>()));
    }

    [Fact]
    public async Task Bad_values_are_refused_with_the_field_named_and_nothing_is_saved()
    {
        var client = await factory.NewUserClientAsync();
        async Task<JsonObject> Refused(string path, object body)
        {
            var response = await client.SendJsonAsync(HttpMethod.Post, $"{Url}/{path}", body, await ETagAsync(client));
            await response.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
            return (await response.ReadJsonAsync())["errors"]!.AsObject();
        }

        Assert.True((await Refused("experience", Job(start: "2020-06", end: "2020-01")))["end"] is not null);
        Assert.True((await Refused("experience", Job(start: "2999-01", end: null, current: true)))["start"] is not null);
        Assert.True((await Refused("experience", Job(employer: new string('x', 201))))["employer"] is not null);
        Assert.True((await Refused("experience", Job(bullets: [new string('x', 1001)])))["bullets[0]"] is not null);
        Assert.True((await Refused("experience", Job(bullets: Enumerable.Repeat("x", 41).ToArray())))["bullets"] is not null);
        Assert.True((await Refused("experience", new { employer = "", title = "" }))["employer"] is not null);
        Assert.True((await Refused("experience", Job(start: "March 2020")))["start"] is not null);
        foreach (var bad in new[] { "javascript:alert(1)", "data:text/html,x", "file:///etc/passwd", "mailto:a@b.example", "ftp://x.example/a", "https://user:pw@github.com/a", "not a link", "https://" + new string('a', 390) + ".com" })
        {
            Assert.True((await Refused("projects", new { kind = "open-source", title = "P", repositoryUrl = bad }))["repositoryUrl"] is not null, bad);
            Assert.True((await Refused("certifications", new { name = "N", credentialUrl = bad }))["credentialUrl"] is not null, bad);
        }
        Assert.True((await Refused("projects", new { kind = "work", title = "P" }))["kind"] is not null);
        Assert.True((await Refused("education", new { institution = "MIT", start = "2020-01", graduation = "2019-01" }))["graduation"] is not null);
        Assert.True((await Refused("certifications", new { name = "N", earned = "2020-05", expires = "2020-01" }))["expires"] is not null);

        var profile = await GetAsync(client);
        Assert.Empty(profile["experience"]!.AsArray());
        Assert.Empty(profile["projects"]!.AsArray());

        // A bare address is made into https; kinds are lower-cased.
        var (ok, body) = await WriteAsync(client, HttpMethod.Post, "projects", new { kind = "Open-Source", title = "P", repositoryUrl = "github.com/avery/p", liveUrl = "http://example.org/x" });
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        Assert.Equal(("open-source", "https://github.com/avery/p", "http://example.org/x"), (body["projects"]![0]!["kind"]!.GetValue<string>(), body["projects"]![0]!["repositoryUrl"]!.GetValue<string>(), body["projects"]![0]!["liveUrl"]!.GetValue<string>()));
    }

    [Fact]
    public async Task A_section_holds_only_so_many_records()
    {
        var client = await factory.NewUserClientAsync();
        for (var i = 0; i < 30; i++)
            Assert.Equal(HttpStatusCode.OK, (await WriteAsync(client, HttpMethod.Post, "education", new { institution = $"School {i}" })).Response.StatusCode);
        var over = await client.SendJsonAsync(HttpMethod.Post, $"{Url}/education", new { institution = "One more" }, await ETagAsync(client));
        await over.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
    }

    [Fact]
    public async Task Links_are_checked_per_site_empty_ones_are_unset_and_a_save_without_links_keeps_them()
    {
        var client = await factory.NewUserClientAsync();
        var ok = await client.SendJsonAsync(HttpMethod.Put, Url, new { skills = Array.Empty<object>(), links = new { linkedin = "linkedin.com/in/avery", github = "https://github.com/avery", portfolio = "", website = "https://avery.example" } }, await ETagAsync(client));
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        var links = (await ok.ReadJsonAsync())["links"]!;
        Assert.Equal(("https://linkedin.com/in/avery", "https://github.com/avery", null, "https://avery.example/"),
            (links["linkedin"]!.GetValue<string>(), links["github"]!.GetValue<string>(), links["portfolio"]?.GetValue<string>(), links["website"]!.GetValue<string>()));

        // An older client that never sends links cannot erase them.
        var without = await client.SendJsonAsync(HttpMethod.Put, Url, new { skills = Array.Empty<object>() }, await ETagAsync(client));
        Assert.Equal("https://github.com/avery", (await without.ReadJsonAsync())["links"]!["github"]!.GetValue<string>());

        foreach (var (field, value) in new[] { ("linkedin", "https://github.com/avery"), ("github", "https://linkedin.com/in/x"), ("website", "javascript:alert(1)"), ("portfolio", "ftp://x.example") })
        {
            var bad = await client.SendJsonAsync(HttpMethod.Put, Url, new { skills = Array.Empty<object>(), links = new Dictionary<string, string> { [field] = value } }, await ETagAsync(client));
            await bad.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
            Assert.NotNull((await bad.ReadJsonAsync())["errors"]![$"links.{field}"]);
        }
        Assert.Equal("https://github.com/avery", (await GetAsync(client))["links"]!["github"]!.GetValue<string>());
    }

    [Fact]
    public async Task Records_can_be_put_in_a_new_order_only_by_naming_every_one_once()
    {
        var client = await factory.NewUserClientAsync();
        var a = await AddJobAsync(client, Job("A"));
        var b = await AddJobAsync(client, Job("B"));
        var c = await AddJobAsync(client, Job("C"));

        var (ok, body) = await WriteAsync(client, HttpMethod.Put, "experience/order", new { ids = new[] { c, a, b } });
        Assert.Equal(HttpStatusCode.OK, ok.StatusCode);
        Assert.Equal(["C", "A", "B"], body["experience"]!.AsArray().Select(e => e!["employer"]!.GetValue<string>()).ToArray());
        foreach (var ids in new[] { new[] { a, b }, new[] { a, a, b, c }, new[] { a, b, Guid.NewGuid().ToString() } })
            Assert.Equal(HttpStatusCode.UnprocessableEntity, (await client.SendJsonAsync(HttpMethod.Put, $"{Url}/experience/order", new { ids }, await ETagAsync(client))).StatusCode);
    }

    [Fact]
    public async Task Pre_existing_profiles_read_with_empty_lists_and_unchanged_skills()
    {
        var client = await factory.NewUserClientAsync();
        var etag = await ETagAsync(client);
        await client.SendJsonAsync(HttpMethod.Put, Url, new { skills = new[] { new { name = "C#", level = "advanced", years = 6, topStrength = true, source = "resume" } } }, etag);

        var profile = await GetAsync(client);

        Assert.Empty(profile["experience"]!.AsArray());
        var skill = Skill(profile, "C#");
        Assert.Equal(("advanced", 6, true), (skill["level"]!.GetValue<string>(), skill["years"]!.GetValue<int>(), skill["topStrength"]!.GetValue<bool>()));
        Assert.Null(skill["usedMonths"]);
    }

    [Fact]
    public async Task Writes_need_the_client_header_and_a_signed_in_user()
    {
        var anonymous = factory.CreateClient();
        anonymous.DefaultRequestHeaders.Add("X-CareerStudio-Client", "web");
        var response = await anonymous.PostAsJsonAsync($"{Url}/experience", Job());
        await response.AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
    }

    [Fact]
    public async Task Fill_from_my_base_resume_proposes_reviewed_records_and_never_deletes_what_is_there()
    {
        var client = await factory.NewUserClientAsync();
        await (await client.GetAsync($"{Url}/import/base-resume")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        await client.SetBaseResumeAsync();
        var manual = await AddJobAsync(client, Job("Typed By Hand", "Tester"));

        var proposal = await (await client.GetAsync($"{Url}/import/base-resume")).ReadJsonAsync();
        Assert.Equal("base-resume", proposal["method"]!.GetValue<string>());
        var item = proposal["records"]!["experience"]![0]!;
        Assert.Equal(("new", "Northwind", "2022-03"), (item["status"]!.GetValue<string>(), item["item"]!["employer"]!.GetValue<string>(), item["item"]!["start"]!.GetValue<string>()));
        Assert.Contains("C#", item["item"]!["skills"]!.AsArray().Select(x => x!.GetValue<string>()));
        Assert.DoesNotContain((await GetAsync(client))["experience"]!.AsArray(), e => e!["employer"]!.GetValue<string>() == "Northwind"); // a proposal stores nothing

        var key = item["key"]!.GetValue<string>();
        var apply = await client.SendJsonAsync(HttpMethod.Post, $"{Url}/import/apply", new
        {
            source = "base-resume",
            experience = new[] { new { key, item = item["item"] } },
            projects = new[] { new { key = "p", experienceKey = key, item = new { kind = "personal", title = "Imported tool", skills = new[] { "Go" } } } },
        }, await ETagAsync(client));
        Assert.Equal(HttpStatusCode.OK, apply.StatusCode);
        var applied = await apply.ReadJsonAsync();
        var job = applied["experience"]!.AsArray().Single(e => e!["employer"]!.GetValue<string>() == "Northwind")!;
        Assert.Equal("base-resume", job["source"]!.GetValue<string>());
        Assert.Equal(job["id"]!.GetValue<string>(), applied["projects"]![0]!["experienceId"]!.GetValue<string>());
        Assert.Equal(2, applied["experience"]!.AsArray().Count);

        // Again: the same job is "same", and the one typed by hand is not mentioned or touched.
        var again = (await (await client.GetAsync($"{Url}/import/base-resume")).ReadJsonAsync())["records"]!["experience"]!.AsArray();
        Assert.Equal(("same", job["id"]!.GetValue<string>()), (again[0]!["status"]!.GetValue<string>(), again[0]!["existingId"]!.GetValue<string>()));

        // The person changes the job; the proposal now says "changed", and replacing it updates in place.
        await WriteAsync(client, HttpMethod.Put, $"experience/{job["id"]!.GetValue<string>()}", new { employer = "Northwind", title = "Lead Engineer", start = "2022-03", current = true, bullets = new[] { "My own wording" } });
        var changed = (await (await client.GetAsync($"{Url}/import/base-resume")).ReadJsonAsync())["records"]!["experience"]![0]!;
        Assert.Equal("changed", changed["status"]!.GetValue<string>());
        var replace = await client.SendJsonAsync(HttpMethod.Post, $"{Url}/import/apply", new { experience = new[] { new { replaceId = changed["existingId"], key, item = changed["item"] } } }, await ETagAsync(client));
        var replaced = await replace.ReadJsonAsync();
        Assert.Equal(2, replaced["experience"]!.AsArray().Count);
        Assert.Contains(replaced["experience"]!.AsArray(), e => e!["id"]!.GetValue<string>() == manual);
    }

    [Fact]
    public async Task Applying_an_import_checks_every_item_the_same_way_as_a_typed_one_and_only_touches_own_records()
    {
        var client = await factory.NewUserClientAsync();
        var other = await factory.NewUserClientAsync();
        var foreign = await AddJobAsync(other, Job());

        var bad = await client.SendJsonAsync(HttpMethod.Post, $"{Url}/import/apply", new
        {
            links = new { github = "javascript:alert(1)" },
            projects = new[] { new { item = new { kind = "personal", title = "P", repositoryUrl = "data:x" } } },
        }, await ETagAsync(client));
        await bad.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        var errors = (await bad.ReadJsonAsync())["errors"]!.AsObject();
        Assert.NotNull(errors["projects[0].repositoryUrl"]);
        Assert.NotNull(errors["links.github"]);

        var stolen = await client.SendJsonAsync(HttpMethod.Post, $"{Url}/import/apply", new { experience = new[] { new { replaceId = foreign, item = Job("Hijack") } } }, await ETagAsync(client));
        await stolen.AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        Assert.Equal("Northwind", (await GetAsync(other))["experience"]![0]!["employer"]!.GetValue<string>());

        await client.SendJsonAsync(HttpMethod.Post, $"{Url}/import/apply", new { experience = new[] { new { item = Job() } } }).ContinueWith(t => t.Result.AssertProblemAsync(HttpStatusCode.PreconditionRequired, "if_match_required")).Unwrap();
    }

    private static string[] SkillNames(JsonNode record) => record["skills"]!.AsArray().Select(x => x!["name"]!.GetValue<string>()).Order().ToArray();

    [Fact]
    public async Task Applying_an_import_to_an_existing_record_only_adds_and_never_removes_a_link_a_skill_or_a_value()
    {
        var client = await factory.NewUserClientAsync();
        var (_, created) = await WriteAsync(client, HttpMethod.Post, "experience", new
        {
            employer = "Contoso", title = "Engineer", client = "Fabrikam", location = "Austin", start = "2020-01", end = "2021-01",
            bullets = new[] { "Mine" }, skills = new[] { "Rust", "Terraform" },
        });
        var id = created["experience"]![0]!["id"]!.GetValue<string>();

        async Task<JsonObject> ApplyAsync(object item, string[]? fields = null)
        {
            var response = await client.SendJsonAsync(HttpMethod.Post, $"{Url}/import/apply", new { experience = new[] { new { replaceId = id, item, fields } } }, await ETagAsync(client));
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            return await response.ReadJsonAsync();
        }

        // The resume's version names only Rust, has no client or location, and other bullets: with no fields chosen, nothing is lost.
        var resumeVersion = new { employer = "Contoso", title = "Engineer", start = "2020-01", end = "2021-01", current = false, bullets = new[] { "From resume" }, skills = new[] { "Rust", "Go" } };
        var kept = await ApplyAsync(resumeVersion);
        var job = kept["experience"]![0]!;
        Assert.Equal(["Go", "Rust", "Terraform"], SkillNames(job)); // links only added
        Assert.Contains(kept["skills"]!.AsArray(), x => x!["name"]!.GetValue<string>() == "Terraform"); // and the skill is still there
        Assert.Equal(("Fabrikam", "Austin", "Mine"), (job["client"]!.GetValue<string>(), job["location"]!.GetValue<string>(), job["bullets"]![0]!.GetValue<string>()));

        // A blank is filled; a value the person chose to take is taken, even over one that was there.
        var filled = await ApplyAsync(new { employer = "Contoso", title = "Engineer", location = "Dallas", current = false, bullets = new[] { "From resume" } }, ["bullets"]);
        var after = filled["experience"]![0]!;
        Assert.Equal(("Austin", "From resume"), (after["location"]!.GetValue<string>(), after["bullets"]![0]!.GetValue<string>())); // location kept: not chosen
        Assert.Equal(["Go", "Rust", "Terraform"], SkillNames(after));
        var chosen = await ApplyAsync(new { employer = "Contoso", title = "Engineer", location = "Dallas", current = false }, ["location"]);
        Assert.Equal("Dallas", chosen["experience"]![0]!["location"]!.GetValue<string>());
        Assert.Equal(["Go", "Rust", "Terraform"], SkillNames(chosen["experience"]![0]!));
    }

    [Fact]
    public async Task Applying_an_import_to_a_project_or_a_qualification_fills_blanks_and_keeps_what_is_there()
    {
        var client = await factory.NewUserClientAsync();
        var projectId = (await WriteAsync(client, HttpMethod.Post, "projects", new { kind = "personal", title = "Tool", description = "Mine", skills = new[] { "Go", "Rust" } })).Body["projects"]![0]!["id"]!.GetValue<string>();
        var eduId = (await WriteAsync(client, HttpMethod.Post, "education", new { institution = "MIT", degree = "BS" })).Body["education"]![0]!["id"]!.GetValue<string>();
        var certId = (await WriteAsync(client, HttpMethod.Post, "certifications", new { name = "AZ-900", issuer = "Microsoft" })).Body["certifications"]![0]!["id"]!.GetValue<string>();

        var response = await client.SendJsonAsync(HttpMethod.Post, $"{Url}/import/apply", new
        {
            projects = new[] { new { replaceId = projectId, item = new { kind = "personal", title = "Tool", description = "Theirs", liveUrl = "https://tool.example", skills = new[] { "Go" } } } },
            education = new[] { new { replaceId = eduId, item = new { institution = "MIT", degree = "MS", field = "CS" } } },
            certifications = new[] { new { replaceId = certId, item = new { name = "AZ-900", issuer = (string?)null, earned = "2020-05" } } },
        }, await ETagAsync(client));

        var body = await response.ReadJsonAsync();
        var project = body["projects"]![0]!;
        Assert.Equal(("Mine", "https://tool.example/"), (project["description"]!.GetValue<string>(), project["liveUrl"]!.GetValue<string>()));
        Assert.Equal(["Go", "Rust"], SkillNames(project));
        var edu = body["education"]![0]!;
        Assert.Equal(("BS", "CS"), (edu["degree"]!.GetValue<string>(), edu["field"]!.GetValue<string>()));
        var cert = body["certifications"]![0]!;
        Assert.Equal(("Microsoft", "2020-05"), (cert["issuer"]!.GetValue<string>(), cert["earned"]!.GetValue<string>()));
    }

    [Fact]
    public async Task Records_added_together_keep_the_order_they_were_sent_in()
    {
        var client = await factory.NewUserClientAsync();
        var apply = await client.SendJsonAsync(HttpMethod.Post, $"{Url}/import/apply", new
        {
            experience = new[] { "A", "B", "C", "D", "E" }.Select(e => new { item = Job(e, "Dev") }).ToArray(),
        }, await ETagAsync(client));
        Assert.Equal(HttpStatusCode.OK, apply.StatusCode);
        for (var i = 0; i < 3; i++)
            Assert.Equal(["A", "B", "C", "D", "E"], (await GetAsync(client))["experience"]!.AsArray().Select(e => e!["employer"]!.GetValue<string>()).ToArray());
    }

    [Fact]
    public async Task A_skill_from_a_job_becomes_the_persons_own_once_they_change_what_it_says_and_a_job_with_no_end_is_undated()
    {
        var client = await factory.NewUserClientAsync();
        var jobId = await AddJobAsync(client, Job(start: "2020-03", end: null, skills: ["Rust"]));
        var profile = await GetAsync(client);
        var kafka = Skill(profile, "Rust");
        Assert.Null(kafka["usedMonths"]); // a start with no end and not ongoing is not one month
        Assert.Equal(1, kafka["undatedUses"]!.GetValue<int>());

        var save = await client.SendJsonAsync(HttpMethod.Put, Url, new { skills = new[] { new { id = kafka["id"]!.GetValue<string>(), name = "Rust", level = "expert", years = 6, topStrength = true, source = "experience" } } }, await ETagAsync(client));
        Assert.Equal("manual", Skill(await save.ReadJsonAsync(), "Rust")["source"]!.GetValue<string>());

        var (_, after) = await WriteAsync(client, HttpMethod.Delete, $"experience/{jobId}", null);
        Assert.Equal(["Rust"], after["skills"]!.AsArray().Select(x => x!["name"]!.GetValue<string>()).ToArray()); // kept: it is theirs now
    }
}
