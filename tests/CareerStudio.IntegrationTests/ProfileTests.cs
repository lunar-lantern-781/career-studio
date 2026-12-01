using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.IntegrationTests;

[Collection(ApiCollection.Name)]
public class ProfileTests(ApiFactory factory)
{
    private const string Url = "/api/v1/profile";
    private const string SoftwareDevelopers = "15-1252.00";

    private static async Task<(JsonObject Body, string ETag)> GetProfileAsync(HttpClient client)
    {
        var response = await client.GetAsync(Url);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (await response.ReadJsonAsync(), response.ETagOf());
    }

    private static object Skill(string name, string? level = null, int? years = null, bool topStrength = false,
        string? kind = null, string? source = null, string? id = null, string? group = null) =>
        new { id, name, kind, group, level, years, topStrength, source };

    private static string[] Names(JsonObject profile) =>
        profile["skills"]!.AsArray().Select(s => s!["name"]!.GetValue<string>()).ToArray();

    [Fact]
    public async Task First_read_returns_an_empty_profile_with_a_stable_etag()
    {
        var client = await factory.NewUserClientAsync();

        var (body, etag) = await GetProfileAsync(client);
        var (_, again) = await GetProfileAsync(client);

        Assert.Null(body["targetRole"]);
        Assert.Null(body["roleCode"]);
        Assert.Empty(body["skills"]!.AsArray());
        Assert.Equal(etag, again);
    }

    [Fact]
    public async Task Concurrent_first_reads_create_one_profile()
    {
        var client = await factory.NewUserClientAsync();
        var responses = await Task.WhenAll(Enumerable.Range(0, 6).Select(_ => client.GetAsync(Url)));

        Assert.All(responses, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        Assert.Single(responses.Select(r => r.ETagOf()).Distinct());
    }

    [Fact]
    public async Task Save_round_trips_role_seniority_and_skills_in_order()
    {
        var client = await factory.NewUserClientAsync();
        var (_, etag) = await GetProfileAsync(client);

        var save = await client.SendJsonAsync(HttpMethod.Put, Url, new
        {
            targetRole = "  Senior Software Engineer ",
            roleCode = SoftwareDevelopers,
            seniority = "Senior",
            skills = new[]
            {
                Skill("C#", "expert", 12, topStrength: true, source: "role", group: "Development environment software"),
                Skill("Zürich résumé 日本語 🚀", "beginner"),
                Skill("Mentoring", kind: "professional"),
            },
        }, etag);

        Assert.Equal(HttpStatusCode.OK, save.StatusCode);
        Assert.NotEqual(etag, save.ETagOf());

        var (body, reloadedETag) = await GetProfileAsync(client);
        Assert.Equal(save.ETagOf(), reloadedETag);
        Assert.Equal("Senior Software Engineer", body["targetRole"]!.GetValue<string>());
        Assert.Equal(SoftwareDevelopers, body["roleCode"]!.GetValue<string>());
        Assert.Equal("Software Developers", body["roleTitle"]!.GetValue<string>());
        Assert.Equal("senior", body["seniority"]!.GetValue<string>());
        Assert.Equal(["C#", "Zürich résumé 日本語 🚀", "Mentoring"], Names(body));

        var first = body["skills"]![0]!;
        Assert.Equal("expert", first["level"]!.GetValue<string>());
        Assert.Equal(12, first["years"]!.GetValue<int>());
        Assert.True(first["topStrength"]!.GetValue<bool>());
        Assert.Equal("role", first["source"]!.GetValue<string>());
        Assert.Equal("Development environment software", first["group"]!.GetValue<string>());
        Assert.Equal("professional", body["skills"]![2]!["kind"]!.GetValue<string>());
        Assert.Null(body["skills"]![2]!["years"]);
    }

    [Fact]
    public async Task Skills_keep_their_id_when_edited_and_reordered_and_omitted_skills_are_removed()
    {
        var client = await factory.NewUserClientAsync();
        var (_, etag) = await GetProfileAsync(client);
        var first = await client.SendJsonAsync(HttpMethod.Put, Url, new { skills = new[] { Skill("C#"), Skill("SQL"), Skill("Go") } }, etag);
        var saved = await first.ReadJsonAsync();
        var ids = saved["skills"]!.AsArray().ToDictionary(s => s!["name"]!.GetValue<string>(), s => s!["id"]!.GetValue<string>());

        var second = await client.SendJsonAsync(HttpMethod.Put, Url, new
        {
            skills = new[] { Skill("SQL Server", "advanced", id: ids["SQL"]), Skill("C#", id: ids["C#"]), Skill("Rust") },
        }, first.ETagOf());

        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        var body = await second.ReadJsonAsync();
        Assert.Equal(["SQL Server", "C#", "Rust"], Names(body));
        Assert.Equal(ids["SQL"], body["skills"]![0]!["id"]!.GetValue<string>());
        Assert.Equal(ids["C#"], body["skills"]![1]!["id"]!.GetValue<string>());
        Assert.DoesNotContain(body["skills"]![2]!["id"]!.GetValue<string>(), ids.Values);
    }

    [Fact]
    public async Task Saving_only_skill_changes_still_issues_a_new_etag()
    {
        var client = await factory.NewUserClientAsync();
        var (_, etag) = await GetProfileAsync(client);
        var first = await client.SendJsonAsync(HttpMethod.Put, Url, new { skills = new[] { Skill("C#") } }, etag);
        var second = await client.SendJsonAsync(HttpMethod.Put, Url, new { skills = new[] { Skill("C#"), Skill("Go") } }, first.ETagOf());

        Assert.Equal(HttpStatusCode.OK, second.StatusCode);
        Assert.NotEqual(first.ETagOf(), second.ETagOf());
    }

    [Fact]
    public async Task Save_requires_if_match()
    {
        var client = await factory.NewUserClientAsync();
        await GetProfileAsync(client);
        var response = await client.SendJsonAsync(HttpMethod.Put, Url, new { skills = Array.Empty<object>() });
        await response.AssertProblemAsync((HttpStatusCode)428, "if_match_required");
    }

    [Fact]
    public async Task Stale_or_malformed_etag_is_rejected_and_nothing_is_overwritten()
    {
        var client = await factory.NewUserClientAsync();
        var (_, etag) = await GetProfileAsync(client);
        var winner = await client.SendJsonAsync(HttpMethod.Put, Url, new { skills = new[] { Skill("Winner") } }, etag);
        Assert.Equal(HttpStatusCode.OK, winner.StatusCode);

        var stale = await client.SendJsonAsync(HttpMethod.Put, Url, new { skills = new[] { Skill("Loser") } }, etag);
        await stale.AssertProblemAsync(HttpStatusCode.PreconditionFailed, "stale_etag");
        var malformed = await client.SendJsonAsync(HttpMethod.Put, Url, new { skills = new[] { Skill("Loser") } }, "\"not-an-etag\"");
        await malformed.AssertProblemAsync(HttpStatusCode.PreconditionFailed, "stale_etag");

        var (body, _) = await GetProfileAsync(client);
        Assert.Equal(["Winner"], Names(body));
    }

    [Fact]
    public async Task Invalid_values_return_422_with_field_paths_and_change_nothing()
    {
        var client = await factory.NewUserClientAsync();
        var (_, etag) = await GetProfileAsync(client);

        var response = await client.SendJsonAsync(HttpMethod.Put, Url, new
        {
            roleCode = "99-9999.99",
            seniority = "wizard",
            skills = new[] { Skill("C#"), Skill("c#"), Skill("", "guru", 99) },
        }, etag);

        await response.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        var errors = (await response.ReadJsonAsync())["errors"]!.AsObject();
        Assert.Equal(
            ["roleCode", "seniority", "skills[1].name", "skills[2].level", "skills[2].name", "skills[2].years"],
            errors.Select(e => e.Key).Order());

        var (body, unchanged) = await GetProfileAsync(client);
        Assert.Empty(body["skills"]!.AsArray());
        Assert.Equal(etag, unchanged);
    }

    [Fact]
    public async Task Profiles_are_private_to_their_owner()
    {
        var alice = await factory.NewUserClientAsync();
        var bob = await factory.NewUserClientAsync();
        var (_, aliceETag) = await GetProfileAsync(alice);
        var saved = await alice.SendJsonAsync(HttpMethod.Put, Url, new { targetRole = "Alice only", skills = new[] { Skill("Secret skill") } }, aliceETag);
        var aliceSkillId = (await saved.ReadJsonAsync())["skills"]![0]!["id"]!.GetValue<string>();

        var (bobBody, bobETag) = await GetProfileAsync(bob);
        Assert.Null(bobBody["targetRole"]);
        Assert.Empty(bobBody["skills"]!.AsArray());

        // Alice's ETag does not open Bob's profile, and sending her skill id creates Bob's own row instead of touching hers.
        var cross = await bob.SendJsonAsync(HttpMethod.Put, Url, new { skills = new[] { Skill("Hijack") } }, saved.ETagOf());
        await cross.AssertProblemAsync(HttpStatusCode.PreconditionFailed, "stale_etag");
        var own = await bob.SendJsonAsync(HttpMethod.Put, Url, new { skills = new[] { Skill("Bob skill", id: aliceSkillId) } }, bobETag);
        Assert.Equal(HttpStatusCode.OK, own.StatusCode);
        Assert.NotEqual(aliceSkillId, (await own.ReadJsonAsync())["skills"]![0]!["id"]!.GetValue<string>());

        var (aliceBody, _) = await GetProfileAsync(alice);
        Assert.Equal(["Secret skill"], Names(aliceBody));
    }

    [Fact]
    public async Task Deleting_a_user_removes_the_profile_and_its_skills()
    {
        var client = await factory.NewUserClientAsync();
        var userId = Guid.Parse(client.DefaultRequestHeaders.GetValues(ApiFactory.UserHeader).Single());
        var (_, etag) = await GetProfileAsync(client);
        await client.SendJsonAsync(HttpMethod.Put, Url, new { skills = new[] { Skill("C#") } }, etag);

        var remaining = await factory.WithDbAsync(async db =>
        {
            var profileId = await db.Profiles.Where(p => p.UserId == userId).Select(p => p.Id).SingleAsync();
            await db.Users.Where(u => u.Id == userId).ExecuteDeleteAsync();
            return await db.Profiles.CountAsync(p => p.Id == profileId) + await db.ProfileSkills.CountAsync(s => s.ProfileId == profileId);
        });

        Assert.Equal(0, remaining);
    }

    [Fact]
    public async Task Profile_and_roles_require_authentication_and_the_client_header()
    {
        var anonymous = factory.CreateClient();
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync(Url)).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.GetAsync("/api/v1/roles?search=nurse")).StatusCode);

        var client = await factory.NewUserClientAsync();
        var (_, etag) = await GetProfileAsync(client);
        client.DefaultRequestHeaders.Remove("X-CareerStudio-Client");
        var response = await client.SendJsonAsync(HttpMethod.Put, Url, new { skills = Array.Empty<object>() }, etag);
        await response.AssertProblemAsync(HttpStatusCode.BadRequest, "csrf_header_missing");
    }

    [Fact]
    public async Task Role_search_finds_roles_by_job_title()
    {
        var client = await factory.NewUserClientAsync();

        var body = await (await client.GetAsync("/api/v1/roles?search=software%20engineer")).ReadJsonAsync();
        var match = body["items"]!.AsArray().Single(i => i!["code"]!.GetValue<string>() == SoftwareDevelopers)!;
        Assert.Equal("Software Developers", match["title"]!.GetValue<string>());
        Assert.NotNull(match["matchedTitle"]);

        var none = await (await client.GetAsync("/api/v1/roles?search=x")).ReadJsonAsync();
        Assert.Empty(none["items"]!.AsArray());
        var missing = await (await client.GetAsync("/api/v1/roles")).ReadJsonAsync();
        Assert.Empty(missing["items"]!.AsArray());
    }

    [Fact]
    public async Task Role_skills_are_returned_with_their_source_and_unknown_roles_are_404()
    {
        var client = await factory.NewUserClientAsync();

        var body = await (await client.GetAsync($"/api/v1/roles/{SoftwareDevelopers}/skills")).ReadJsonAsync();
        Assert.StartsWith("O*NET", body["source"]!.GetValue<string>());
        var skills = body["skills"]!.AsArray();
        Assert.True(skills.Count > 20);
        Assert.True(skills[0]!["inDemand"]!.GetValue<bool>());
        Assert.Contains(skills, s => s!["name"]!.GetValue<string>() == "Python");

        var unknown = await client.GetAsync("/api/v1/roles/99-9999.99/skills");
        await unknown.AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task Related_skills_are_suggested_for_the_names_sent_and_nothing_is_stored()
    {
        var client = await factory.NewUserClientAsync();

        var response = await client.PostAsJsonAsync("/api/v1/skills/related", new { names = new[] { "Microsoft ASP.NET", "C#" } });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var items = (await response.ReadJsonAsync())["items"]!.AsArray();
        var names = items.Select(i => i!["name"]!.GetValue<string>()).ToArray();
        Assert.Contains("Entity Framework", names);
        Assert.DoesNotContain("C#", names);
        var ef = items.Single(i => i!["name"]!.GetValue<string>() == "Entity Framework")!;
        Assert.Equal("Microsoft ASP.NET", ef["because"]![0]!.GetValue<string>());

        var (profile, _) = await GetProfileAsync(client);
        Assert.Empty(profile["skills"]!.AsArray());
    }

    [Fact]
    public async Task Related_skills_tolerate_empty_input_and_reject_oversized_or_anonymous_requests()
    {
        var client = await factory.NewUserClientAsync();

        var empty = await client.PostAsJsonAsync("/api/v1/skills/related", new { });
        Assert.Empty((await empty.ReadJsonAsync())["items"]!.AsArray());

        var tooMany = await client.PostAsJsonAsync("/api/v1/skills/related", new { names = Enumerable.Range(0, 201).Select(i => $"S{i}") });
        await tooMany.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");

        var anonymous = factory.CreateClient();
        anonymous.DefaultRequestHeaders.Add("X-CareerStudio-Client", "web");
        Assert.Equal(HttpStatusCode.Unauthorized, (await anonymous.PostAsJsonAsync("/api/v1/skills/related", new { names = new[] { "C#" } })).StatusCode);
    }

    [Fact]
    public async Task A_skill_added_from_related_suggestions_keeps_that_source()
    {
        var client = await factory.NewUserClientAsync();
        var (_, etag) = await GetProfileAsync(client);
        var save = await client.SendJsonAsync(HttpMethod.Put, Url, new { skills = new[] { Skill("Entity Framework", source: "related") } }, etag);
        Assert.Equal("related", (await save.ReadJsonAsync())["skills"]![0]!["source"]!.GetValue<string>());
    }
}
