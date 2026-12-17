using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.IntegrationTests;

/// <summary>Changing which applied tailoring changes are in use, after the tailored resume is made (Sprint 03, story 1).</summary>
public class TailoringAdjustTests(AiEnabledFactory factory) : IClassFixture<AiEnabledFactory>
{
    private const string Url = PositionHelpers.Url;
    private const string Mentored = "Mentored 5 engineers.";
    private const string Coached = "Coached and mentored 5 engineers.";
    private const string Summary = "Backend engineer with 10 years of experience in C#.";
    private const string NewSummary = "Seasoned backend engineer with 10 years of experience in C#.";

    private static string Answer() => "{\"changes\":[" + string.Join(',',
        "{\"type\":\"rewrite_bullet\",\"entry_id\":\"ent_1\",\"bullet_id\":\"b2\",\"text\":\"" + Coached + "\",\"order\":null,\"reason\":\"Serves the job.\"}",
        "{\"type\":\"rewrite_summary\",\"entry_id\":\"ent_sum\",\"bullet_id\":null,\"text\":\"" + NewSummary + "\",\"order\":null,\"reason\":\"Leads with seniority.\"}",
        "{\"type\":\"reorder_skills\",\"entry_id\":\"ent_sk\",\"bullet_id\":null,\"text\":null,\"order\":[\"C#\",\"SQL Server\",\"Kubernetes\",\"Docker\"],\"reason\":\"Job skills first.\"}") + "]}";

    /// <summary>A job with a proposal of three changes, all applied. Returns the client, position, tailoring and tailored resume ids and the change ids by type.</summary>
    private async Task<(HttpClient Client, string Position, string Tailoring, string Resume, Dictionary<string, string> Ids)> AppliedAsync(bool terraform = false)
    {
        factory.Model.Fail = false;
        factory.Model.Answer = Answer();
        var client = await factory.NewUserClientAsync();
        await client.SetSkillsAsync(terraform ? ["C#", "SQL Server", "Terraform"] : ["C#", "SQL Server"]);
        await client.SetBaseResumeAsync();
        var position = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        var proposal = await (await client.PostAsync($"{Url}/{position}/tailoring", null)).ReadJsonAsync();
        var ids = proposal["changes"]!.AsArray().GroupBy(c => c!["type"]!.GetValue<string>()).Where(g => g.Key is "rewrite_bullet" or "rewrite_summary" or "reorder_skills").ToDictionary(g => g.Key, g => g.First()!["id"]!.GetValue<string>());
        Assert.Equal(3, ids.Count);
        var accepted = proposal["changes"]!.AsArray().Where(c => c!["type"]!.GetValue<string>() != "suggest_skill").Select(c => c!["id"]!.GetValue<string>()).ToArray();
        var applied = await (await client.PostAsJsonAsync($"{Url}/{position}/tailoring/{proposal["id"]}/apply", new { accepted })).ReadJsonAsync();
        return (client, position, proposal["id"]!.GetValue<string>(), applied["tailoredResume"]!["id"]!.GetValue<string>(), ids);
    }

    private static Task<HttpResponseMessage> AdjustAsync(HttpClient client, string position, string tailoring, params string[] accepted) =>
        client.PutAsJsonAsync($"{Url}/{position}/tailoring/{tailoring}/decisions", new { accepted });

    private static async Task<JsonObject> ResumeAsync(HttpClient client, string id) => await (await client.GetAsync($"/api/v1/resumes/{id}")).ReadJsonAsync();
    private static string[] Points(JsonObject resume, string section) => TailoringHelpers.Texts(TailoringHelpers.Section(resume, section)["entries"]![0]!);
    private static string SummaryOf(JsonObject resume) => TailoringHelpers.Section(resume, "summary")["entries"]![0]!["fields"]!["text"]!.GetValue<string>();
    private static Dictionary<string, string?> Decisions(JsonNode tailoring) => tailoring["changes"]!.AsArray().ToDictionary(c => c!["id"]!.GetValue<string>(), c => c!["decision"]?.GetValue<string>());

    [Fact]
    public async Task Unticking_takes_a_change_back_ticking_puts_it_back_and_every_adjust_is_one_revision_with_no_ai_call()
    {
        var (client, position, tailoring, resumeId, ids) = await AppliedAsync();
        var calls = factory.Model.ToolsOffered.Count;
        var all = ids.Values.ToArray();
        Assert.Equal([Coached], Points(await ResumeAsync(client, resumeId), "experience").Skip(1).Take(1));

        // Take two back: the wording and the skills order. The summary stays.
        var response = await AdjustAsync(client, position, tailoring, ids["rewrite_summary"]);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var body = await response.ReadJsonAsync();
        Assert.Equal(new[] { ids["rewrite_bullet"], ids["reorder_skills"] }.Order(), body["changed"]!.AsArray().Select(x => x!.GetValue<string>()).Order());
        Assert.Empty(body["kept"]!.AsArray());
        Assert.NotNull(body["revisionId"]);
        var resume = await ResumeAsync(client, resumeId);
        Assert.Equal(Mentored, Points(resume, "experience")[1]);
        Assert.Equal(["Docker", "C#", "SQL Server", "Kubernetes"], Points(resume, "skills"));
        Assert.Equal(NewSummary, SummaryOf(resume));
        Assert.Equal(("accepted", "rejected", "rejected"), (Decisions(body["tailoring"]!)[ids["rewrite_summary"]], Decisions(body["tailoring"]!)[ids["rewrite_bullet"]], Decisions(body["tailoring"]!)[ids["reorder_skills"]]));
        Assert.NotNull(body["tailoring"]!["changes"]!.AsArray().First()!["decision"]);
        Assert.Equal(calls, factory.Model.ToolsOffered.Count); // the AI was never asked

        // The same again changes nothing and writes no revision.
        Assert.Null((await (await AdjustAsync(client, position, tailoring, ids["rewrite_summary"])).ReadJsonAsync())["revisionId"]);

        // Put them back (all three): one more revision, and the record says so.
        var back = await (await AdjustAsync(client, position, tailoring, all)).ReadJsonAsync();
        Assert.NotEqual(body["revisionId"]!.GetValue<string>(), back["revisionId"]!.GetValue<string>());
        resume = await ResumeAsync(client, resumeId);
        Assert.Equal(Coached, Points(resume, "experience")[1]);
        Assert.Equal(["C#", "SQL Server", "Kubernetes", "Docker"], Points(resume, "skills"));
        Assert.All(ids.Values, id => Assert.Equal("accepted", Decisions(back["tailoring"]!)[id]));

        // Undo is one version back: the versions list now has one more than before.
        var versions = await (await client.GetAsync($"/api/v1/resumes/{resumeId}/revisions")).ReadJsonAsync();
        Assert.True(versions["items"]!.AsArray().Count >= 3);
        // And the stored decisions come back on a fresh read.
        var latest = (await (await client.GetAsync($"{Url}/{position}/tailoring")).ReadJsonAsync())["tailoring"]!;
        Assert.All(ids.Values, id => Assert.Equal("accepted", Decisions(latest)[id]));
    }

    [Fact]
    public async Task A_point_the_person_edited_by_hand_is_kept_and_reported_never_overwritten()
    {
        var (client, position, tailoring, resumeId, ids) = await AppliedAsync();
        var resume = await client.GetAsync($"/api/v1/resumes/{resumeId}");
        var body = await resume.ReadJsonAsync();
        TailoringHelpers.Section(body, "experience")["entries"]![0]!["bullets"]![1]!["text"] = "Coached my five engineers weekly.";
        Assert.Equal(HttpStatusCode.OK, (await client.PutResumeAsync(body, resume.ETagOf())).StatusCode);

        // Asked to take back the wording and the skills order: the order goes, the edited point stays and is reported.
        var result = await (await AdjustAsync(client, position, tailoring, ids["rewrite_summary"])).ReadJsonAsync();

        var kept = Assert.Single(result["kept"]!.AsArray())!;
        Assert.Equal((ids["rewrite_bullet"], "edited_by_you"), (kept["id"]!.GetValue<string>(), kept["reason"]!.GetValue<string>()));
        Assert.Equal("Coached my five engineers weekly.", Points(await ResumeAsync(client, resumeId), "experience")[1]);
        Assert.Equal(["Docker", "C#", "SQL Server", "Kubernetes"], Points(await ResumeAsync(client, resumeId), "skills"));
        Assert.Equal("accepted", Decisions(result["tailoring"]!)[ids["rewrite_bullet"]]); // still recorded as used: nothing was changed
        Assert.Equal("rejected", Decisions(result["tailoring"]!)[ids["reorder_skills"]]);
    }

    [Fact]
    public async Task A_changed_base_resume_does_not_stop_changes_that_need_only_the_current_resume()
    {
        var (client, position, tailoring, resumeId, ids) = await AppliedAsync();
        var baseId = (await (await client.GetAsync("/api/v1/profile")).ReadJsonAsync())["baseResume"]!["id"]!.GetValue<string>();
        var baseResume = await client.GetAsync($"/api/v1/resumes/{baseId}");
        var edited = await baseResume.ReadJsonAsync();
        TailoringHelpers.Section(edited, "summary")["entries"]![0]!["fields"]!["text"] = "Edited since.";
        Assert.Equal(HttpStatusCode.OK, (await client.PutResumeAsync(edited, baseResume.ETagOf())).StatusCode);

        var response = await AdjustAsync(client, position, tailoring, ids["rewrite_bullet"], ids["rewrite_summary"]);

        Assert.Equal(HttpStatusCode.OK, response.StatusCode); // no change here needs the base: each is taken back from its own before and after
        Assert.Equal(["Docker", "C#", "SQL Server", "Kubernetes"], Points(await ResumeAsync(client, resumeId), "skills"));
        Assert.Equal("Edited since.", SummaryOf(await ResumeAsync(client, baseId)));
    }

    [Fact]
    public async Task A_new_point_removed_in_the_preview_is_recorded_as_not_used()
    {
        var (client, position, tailoring, resumeId, ids) = await AppliedAsync();
        var resume = await client.GetAsync($"/api/v1/resumes/{resumeId}");
        var body = await resume.ReadJsonAsync();
        // The bullet the rewrite was made to is taken out by hand, as the preview's Remove does.
        TailoringHelpers.Section(body, "experience")["entries"]![0]!["bullets"]!.AsArray().RemoveAt(1);
        Assert.Equal(HttpStatusCode.OK, (await client.PutResumeAsync(body, resume.ETagOf())).StatusCode);

        var result = await (await AdjustAsync(client, position, tailoring, ids.Values.ToArray())).ReadJsonAsync();

        Assert.Equal([ids["rewrite_bullet"]], result["reconciled"]!.AsArray().Select(x => x!.GetValue<string>()).ToArray());
        // Asked for as used by a list from before the removal, it is not put back, and nothing is reported as kept: it is simply recorded.
        Assert.Empty(result["kept"]!.AsArray());
        Assert.Equal("rejected", Decisions(result["tailoring"]!)[ids["rewrite_bullet"]]);
    }

    [Fact]
    public async Task Two_quick_calls_give_what_they_would_in_order_and_the_record_matches_the_resume()
    {
        var (client, position, tailoring, resumeId, ids) = await AppliedAsync();
        var all = ids.Values.ToArray();

        var calls = await Task.WhenAll(
            AdjustAsync(client, position, tailoring, ids["rewrite_summary"]),
            AdjustAsync(client, position, tailoring, ids["rewrite_bullet"], ids["reorder_skills"]),
            AdjustAsync(client, position, tailoring, all),
            AdjustAsync(client, position, tailoring));

        Assert.All(calls, r => Assert.Equal(HttpStatusCode.OK, r.StatusCode));
        // Whatever order they ran in, what is recorded is what the resume shows, change by change.
        var latest = (await (await client.GetAsync($"{Url}/{position}/tailoring")).ReadJsonAsync())["tailoring"]!;
        var decisions = Decisions(latest);
        var resume = await ResumeAsync(client, resumeId);
        Assert.Equal(decisions[ids["rewrite_bullet"]] == "accepted" ? Coached : Mentored, Points(resume, "experience")[1]);
        Assert.Equal(decisions[ids["rewrite_summary"]] == "accepted" ? NewSummary : Summary, SummaryOf(resume));
        Assert.Equal(decisions[ids["reorder_skills"]] == "accepted" ? "C#" : "Docker", Points(resume, "skills")[0]);
        // And it is exactly the last call to run: one of the four requested sets.
        var accepted = decisions.Where(d => d.Value == "accepted").Select(d => d.Key).Order().ToArray();
        string[][] sets = [[ids["rewrite_summary"]], [ids["rewrite_bullet"], ids["reorder_skills"]], all, []];
        Assert.Contains(sets, s => s.Order().SequenceEqual(accepted));
    }

    [Fact]
    public async Task Adjusting_needs_an_applied_tailoring_known_ids_and_the_owner()
    {
        factory.Model.Fail = false;
        factory.Model.Answer = Answer();
        var client = await factory.NewUserClientAsync();
        await client.SetBaseResumeAsync();
        var position = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        var proposal = await (await client.PostAsync($"{Url}/{position}/tailoring", null)).ReadJsonAsync();
        var tailoring = proposal["id"]!.GetValue<string>();

        await (await AdjustAsync(client, position, tailoring, "chg_1")).AssertProblemAsync(HttpStatusCode.Conflict, "invalid_state"); // not applied yet

        var applied = await (await client.PostAsJsonAsync($"{Url}/{position}/tailoring/{tailoring}/apply", new { accepted = new[] { "chg_1" } })).ReadJsonAsync();
        await (await AdjustAsync(client, position, tailoring, "chg_1", "chg_99")).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        await (await client.PutAsJsonAsync($"{Url}/{position}/tailoring/{tailoring}/decisions", new { })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        await (await AdjustAsync(client, position, Guid.NewGuid().ToString(), "chg_1")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");

        var other = await factory.NewUserClientAsync();
        await (await AdjustAsync(other, position, tailoring, "chg_1")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        Assert.Equal("applied", applied["status"]!.GetValue<string>());

        // The tailored resume is deleted: nothing to adjust, and it says so.
        var resumeId = applied["tailoredResume"]!["id"]!.GetValue<string>();
        var gone = Guid.Parse(resumeId);
        await factory.WithDbAsync(async db => await db.Resumes.Where(r => r.Id == gone).ExecuteDeleteAsync());
        await (await AdjustAsync(client, position, tailoring, "chg_1")).AssertProblemAsync(HttpStatusCode.Conflict, "invalid_state");
    }

    [Fact]
    public async Task A_skill_added_by_the_application_is_taken_out_and_put_back()
    {
        var (client, position, tailoring, resumeId, ids) = await AppliedAsync(terraform: true);
        var latest = (await (await client.GetAsync($"{Url}/{position}/tailoring")).ReadJsonAsync())["tailoring"]!;
        var skill = latest["changes"]!.AsArray().FirstOrDefault(c => c!["type"]!.GetValue<string>() == "add_skill");
        Assert.NotNull(skill); // the profile lists Terraform, the job asks for it and the resume does not say it
        var skillId = skill["id"]!.GetValue<string>();
        var text = skill["after"]!.GetValue<string>();
        Assert.Contains(text, Points(await ResumeAsync(client, resumeId), "skills"));

        var without = await (await AdjustAsync(client, position, tailoring, ids.Values.ToArray())).ReadJsonAsync();
        Assert.Equal([skillId], without["changed"]!.AsArray().Select(x => x!.GetValue<string>()).ToArray());
        Assert.DoesNotContain(text, Points(await ResumeAsync(client, resumeId), "skills"));

        await AdjustAsync(client, position, tailoring, ids.Values.Append(skillId).ToArray());
        Assert.Contains(text, Points(await ResumeAsync(client, resumeId), "skills"));
    }

    private const string Docker = "Containerised the ledger services with Docker for repeatable releases.";

    /// <summary>A job whose proposal has a reworded point and a new point (Docker), both applied. The second id is the new point.</summary>
    private async Task<(HttpClient Client, string Position, string Tailoring, string Resume, string Rewrite, string Added)> AppliedWithNewPointAsync()
    {
        factory.Model.Fail = false;
        factory.Model.Answer = "{\"changes\":[" + string.Join(',',
            "{\"type\":\"rewrite_bullet\",\"entry_id\":\"ent_1\",\"bullet_id\":\"b2\",\"text\":\"" + Coached + "\",\"order\":null,\"reason\":\"Serves the job.\"}",
            "{\"type\":\"add_bullet\",\"entry_id\":\"ent_1\",\"bullet_id\":null,\"text\":\"" + Docker + "\",\"order\":null,\"reason\":\"The job asks for Docker.\"}") + "]}";
        var client = await factory.NewUserClientAsync();
        await client.SetSkillsAsync("C#", "SQL Server", "Docker");
        await client.SetBaseResumeAsync();
        var position = (await client.CreatePositionAsync(description:
            "We need a backend engineer to build payment services in C#, package and release them with Docker, and tune SQL Server queries."))["id"]!.GetValue<string>();
        var proposal = await (await client.PostAsync($"{Url}/{position}/tailoring", null)).ReadJsonAsync();
        string Id(string type) => proposal["changes"]!.AsArray().First(c => c!["type"]!.GetValue<string>() == type)!["id"]!.GetValue<string>();
        var (rewrite, added) = (Id("rewrite_bullet"), Id("add_bullet"));
        var applied = await (await client.PostAsJsonAsync($"{Url}/{position}/tailoring/{proposal["id"]}/apply", new { accepted = new[] { rewrite, added } })).ReadJsonAsync();
        return (client, position, proposal["id"]!.GetValue<string>(), applied["tailoredResume"]!["id"]!.GetValue<string>(), rewrite, added);
    }

    private static async Task EditPointsAsync(HttpClient client, string resumeId, Action<JsonArray> edit)
    {
        var resume = await client.GetAsync($"/api/v1/resumes/{resumeId}");
        var body = await resume.ReadJsonAsync();
        edit(TailoringHelpers.Section(body, "experience")["entries"]![0]!["bullets"]!.AsArray());
        Assert.Equal(HttpStatusCode.OK, (await client.PutResumeAsync(body, resume.ETagOf())).StatusCode);
    }

    [Fact]
    public async Task A_new_point_removed_by_hand_is_not_put_back_by_a_list_from_before_and_only_by_a_tick_made_after_seeing_it_marked_not_used()
    {
        var (client, position, tailoring, resumeId, rewrite, added) = await AppliedWithNewPointAsync();
        Assert.Contains(Docker, Points(await ResumeAsync(client, resumeId), "experience"));
        await EditPointsAsync(client, resumeId, bullets => bullets.Remove(bullets.First(b => b!["text"]!.GetValue<string>() == Docker)));

        // The page still holds the old full set and unticks the reworded point. The removed one is reported and stays out.
        var result = await (await AdjustAsync(client, position, tailoring, added)).ReadJsonAsync();
        Assert.Equal([added], result["reconciled"]!.AsArray().Select(x => x!.GetValue<string>()).ToArray());
        Assert.Equal([rewrite], result["changed"]!.AsArray().Select(x => x!.GetValue<string>()).ToArray());
        Assert.DoesNotContain(Docker, Points(await ResumeAsync(client, resumeId), "experience"));
        Assert.Equal("rejected", Decisions(result["tailoring"]!)[added]);

        // An Undo that sends the earlier full set back: the removed point stays out and is said to be.
        var undo = await (await AdjustAsync(client, position, tailoring, rewrite, added)).ReadJsonAsync();
        var kept = Assert.Single(undo["kept"]!.AsArray())!;
        Assert.Equal((added, "taken_out_by_you"), (kept["id"]!.GetValue<string>(), kept["reason"]!.GetValue<string>()));
        Assert.Equal([rewrite], undo["changed"]!.AsArray().Select(x => x!.GetValue<string>()).ToArray());
        Assert.DoesNotContain(Docker, Points(await ResumeAsync(client, resumeId), "experience"));

        // The person ticks it again after seeing that: now it is put back.
        var again = await (await client.PutAsJsonAsync($"{Url}/{position}/tailoring/{tailoring}/decisions", new { accepted = new[] { rewrite, added }, readd = new[] { added } })).ReadJsonAsync();
        Assert.Empty(again["kept"]!.AsArray());
        Assert.Contains(Docker, Points(await ResumeAsync(client, resumeId), "experience"));
        Assert.Equal("accepted", Decisions(again["tailoring"]!)[added]);
        // Later calls that send it as used do not treat it as taken out any more.
        Assert.Empty((await (await AdjustAsync(client, position, tailoring, rewrite, added)).ReadJsonAsync())["kept"]!.AsArray());
    }

    [Fact]
    public async Task A_new_point_the_person_reworded_keeps_their_wording_when_an_old_full_list_is_sent()
    {
        var (client, position, tailoring, resumeId, rewrite, added) = await AppliedWithNewPointAsync();
        await EditPointsAsync(client, resumeId, bullets => bullets.First(b => b!["text"]!.GetValue<string>() == Docker)!["text"] = "Shipped the ledger in containers my own way.");

        var result = await (await AdjustAsync(client, position, tailoring, added)).ReadJsonAsync();

        var points = Points(await ResumeAsync(client, resumeId), "experience");
        Assert.Contains("Shipped the ledger in containers my own way.", points);
        Assert.DoesNotContain(Docker, points); // their wording is the only version there is: the original is not added back beside it
        Assert.Equal([added], result["reconciled"]!.AsArray().Select(x => x!.GetValue<string>()).ToArray());
        Assert.Equal(Mentored, points[1]); // the other change was taken back as asked
    }

    [Fact]
    public async Task A_skill_added_by_the_application_and_removed_by_hand_is_not_put_back_by_an_old_full_list()
    {
        var (client, position, tailoring, resumeId, ids) = await AppliedAsync(terraform: true);
        var latest = (await (await client.GetAsync($"{Url}/{position}/tailoring")).ReadJsonAsync())["tailoring"]!;
        var skill = latest["changes"]!.AsArray().First(c => c!["type"]!.GetValue<string>() == "add_skill")!;
        var (skillId, text) = (skill["id"]!.GetValue<string>(), skill["after"]!.GetValue<string>());
        var resume = await client.GetAsync($"/api/v1/resumes/{resumeId}");
        var body = await resume.ReadJsonAsync();
        var skills = TailoringHelpers.Section(body, "skills")["entries"]![0]!["bullets"]!.AsArray();
        skills.Remove(skills.First(b => b!["text"]!.GetValue<string>() == text));
        Assert.Equal(HttpStatusCode.OK, (await client.PutResumeAsync(body, resume.ETagOf())).StatusCode);

        var result = await (await AdjustAsync(client, position, tailoring, ids.Values.Append(skillId).Where(i => i != ids["rewrite_summary"]).ToArray())).ReadJsonAsync();

        Assert.Equal([skillId], result["reconciled"]!.AsArray().Select(x => x!.GetValue<string>()).ToArray());
        Assert.DoesNotContain(text, Points(await ResumeAsync(client, resumeId), "skills"));
        Assert.Equal(Summary, SummaryOf(await ResumeAsync(client, resumeId))); // the summary the page unticked was taken back
    }

    [Fact]
    public async Task Adjusting_measures_the_keywords_again_and_keeps_a_removed_points_place()
    {
        var (client, position, tailoring, _, rewrite, added) = await AppliedWithNewPointAsync();
        var before = (await (await client.GetAsync($"{Url}/{position}/tailoring")).ReadJsonAsync())["tailoring"]!["keywordMatch"]!["after"]!.GetValue<int>();

        var result = await (await AdjustAsync(client, position, tailoring, rewrite)).ReadJsonAsync(); // the Docker point is taken out

        var after = result["tailoring"]!["keywordMatch"]!["after"]!.GetValue<int>();
        Assert.True(after <= before);
        var latest = (await (await client.GetAsync($"{Url}/{position}/tailoring")).ReadJsonAsync())["tailoring"]!;
        Assert.Equal(after, latest["keywordMatch"]!["after"]!.GetValue<int>());
        Assert.Equal(added, result["changed"]![0]!.GetValue<string>());
    }
}
