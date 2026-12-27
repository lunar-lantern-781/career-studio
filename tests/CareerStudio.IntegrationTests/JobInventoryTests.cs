using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using CareerStudio.Modules.Jobs.ExternalServices;
using CareerStudio.Modules.Jobs.Managers;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace CareerStudio.IntegrationTests;

/// <summary>Employers' boards as the tests say they are: what each lists now, or that it cannot be read.</summary>
public sealed class FakeBoards : IJobBoardReader
{
    public Dictionary<string, List<BoardJob>> Boards { get; } = new(StringComparer.Ordinal);
    public HashSet<string> Down { get; } = new(StringComparer.Ordinal);
    /// <summary>Boards whose reading stops short of the end (too many jobs, or a page that failed).</summary>
    public HashSet<string> Incomplete { get; } = new(StringComparer.Ordinal);
    /// <summary>What each system says about a board name, for discovery: "system/name".</summary>
    public Dictionary<string, BoardIdentity> Identities { get; } = new(StringComparer.Ordinal);
    public int Asked;

    public Task<BoardReading> ReadAsync(string ats, string boardId, IReadOnlySet<string> described, CancellationToken ct)
    {
        Interlocked.Increment(ref Asked);
        if (Down.Contains(boardId)) throw new JobBoardException("The board answered 500.");
        return Boards.TryGetValue($"{ats}/{boardId}", out var jobs)
            ? Task.FromResult(new BoardReading([.. jobs], !Incomplete.Contains(boardId), 1, 0))
            : throw new JobBoardException("There is no board with that name.") { NotFound = true };
    }

    public Task<BoardIdentity> IdentifyAsync(string ats, string boardId, CancellationToken ct) =>
        Identities.TryGetValue($"{ats}/{boardId}", out var found) ? Task.FromResult(found) : throw new JobBoardException("There is no board with that name.") { NotFound = true };
}

public sealed class JobInventoryFactory : JobSearchFactory
{
    public FakeBoards Boards { get; } = new();

    protected override Dictionary<string, string?> ExtraSettings => new(base.ExtraSettings)
    {
        ["JobInventory:Enabled"] = "true",
        ["JobInventory:PauseMilliseconds"] = "0",
        ["JobInventory:DiscoveryBatch"] = "500",
        ["JobSearch:DailySearchesPerAccount"] = "50",
        ["JobSearch:MonthlySearches"] = "500",
    };

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services => services.AddSingleton<IJobBoardReader>(Boards));
    }
}

public class JobInventoryTests(JobInventoryFactory factory) : IClassFixture<JobInventoryFactory>
{
    internal const string Url = "/api/v1/job-inventory";

    internal static BoardJob Job(string id, string title, string? place = "Chicago, IL", bool remote = false, string? country = null, string description = "Build services in C# and SQL Server.") =>
        new(id, null, title, place, country, remote, "Engineering", "Full-time", null, description, $"https://boards.example/contoso/{id}/apply", $"https://boards.example/contoso/{id}", new DateTime(2026, 12, 1, 0, 0, 0, DateTimeKind.Utc).AddHours(int.Parse(id)));

    /// <summary>Asks for a reading and waits for it to finish, as the owner's page does by asking again.</summary>
    internal static async Task<JsonObject> ReadAsync(HttpClient owner, string? employerId = null)
    {
        // "Not running" alone could be the state before this reading was picked up: it is finished when every board
        // it was asked for shows a newer reading than before.
        static Dictionary<string, string?> LastRuns(JsonObject state) => state["items"]!.AsArray()
            .Where(e => e!["enabled"]!.GetValue<bool>()).ToDictionary(e => e!["id"]!.GetValue<string>(), e => e!["lastRunAt"]?.ToJsonString());
        var before = LastRuns(await (await owner.GetAsync(Url)).ReadJsonAsync());
        var asked = employerId is null ? before.Keys.ToList() : [employerId];
        Assert.Equal(HttpStatusCode.Accepted, (await owner.PostAsJsonAsync<object>($"{Url}/run", employerId is null ? new { } : new { employerId })).StatusCode);
        for (var i = 0; i < 400; i++)
        {
            var now = await (await owner.GetAsync(Url)).ReadJsonAsync();
            var runs = LastRuns(now);
            if (!now["running"]!.GetValue<bool>() && asked.All(id => runs.TryGetValue(id, out var at) && at is not null && at != before.GetValueOrDefault(id))) return now;
            await Task.Delay(25);
        }
        throw new TimeoutException("The reading did not finish.");
    }

    internal static async Task<List<JsonNode>> SearchAsync(HttpClient client, string query) =>
        [.. (await (await client.GetAsync($"/api/v1/job-search?{query}")).ReadJsonAsync())["items"]!.AsArray().Select(i => i!)];

    [Fact]
    public async Task Jobs_are_read_from_employers_boards_kept_in_step_with_them_and_shown_first_in_a_search()
    {
        factory.Jobs.Fail = false;
        factory.Jobs.IsConfigured = true;
        var owner = await factory.NewUserClientAsync();

        // The proposed boards are added switched off, once; with none switched on there is nothing to read.
        var seeded = await (await owner.PostAsync($"{Url}/seed", null)).ReadJsonAsync();
        Assert.Equal((JobBoardSeeds.All.Count, 0, 0, true), (seeded["employers"]!.GetValue<int>(), seeded["enabledEmployers"]!.GetValue<int>(), seeded["activeJobs"]!.GetValue<int>(), seeded["shown"]!.GetValue<bool>()));
        Assert.Equal(JobBoardSeeds.All.Count, (await (await owner.PostAsync($"{Url}/seed", null)).ReadJsonAsync())["employers"]!.GetValue<int>());
        await (await owner.PostAsJsonAsync($"{Url}/run", new { })).AssertProblemAsync(HttpStatusCode.Conflict, "nothing_to_read");
        Assert.Equal(0, factory.Boards.Asked);

        // A board is added by its name on a system that is read. Anything that is not a plain name is refused.
        foreach (var bad in new object[] { new { name = "Contoso", ats = "workday", boardId = "contoso" }, new { name = "Contoso", ats = "greenhouse", boardId = "../../admin" }, new { name = "", ats = "lever", boardId = "contoso" } })
            await (await owner.PostAsJsonAsync($"{Url}/employers", bad)).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        var added = await (await owner.PostAsJsonAsync($"{Url}/employers", new { name = "Contoso Mutual", ats = "greenhouse", boardId = "contoso-test" })).ReadJsonAsync();
        var contoso = added["items"]!.AsArray().Single(e => e!["boardId"]!.GetValue<string>() == "contoso-test")!;
        Assert.Equal((false, "https://boards.greenhouse.io/contoso-test"), (contoso["enabled"]!.GetValue<bool>(), contoso["boardAddress"]!.GetValue<string>()));
        await (await owner.PostAsJsonAsync($"{Url}/employers", new { name = "Again", ats = "greenhouse", boardId = "contoso-test" })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        var id = contoso["id"]!.GetValue<string>();
        await (await owner.PostAsJsonAsync($"{Url}/run", new { employerId = id })).AssertProblemAsync(HttpStatusCode.Conflict, "nothing_to_read");
        Assert.Equal(HttpStatusCode.OK, (await owner.PutAsJsonAsync($"{Url}/employers/{id}", new { enabled = true })).StatusCode);

        factory.Boards.Boards["greenhouse/contoso-test"] =
        [
            Job("1", "Senior Backend Engineer"), Job("2", "Backend Engineer II", "Remote - US", remote: true), Job("3", "Account Executive"),
            Job("4", "Backend Engineer", "London", country: "GB"), Job("5", "JavaScript Engineer", description: "Build the web app."), Job("2", "A second job with the same id"),
        ];
        var first = await ReadAsync(owner);
        Assert.Equal((5, 1), (first["activeJobs"]!.GetValue<int>(), first["enabledEmployers"]!.GetValue<int>()));
        var row = first["items"]!.AsArray().Single(e => e!["id"]!.GetValue<string>() == id)!;
        Assert.Equal(5, row["activeJobs"]!.GetValue<int>());
        Assert.NotNull(row["lastSuccessAt"]);
        Assert.Null(row["lastError"]);

        // A search shows the employer's own jobs first, the ones with most of the title's words leading, then the
        // service's. A job known to be in another country is left out; "Java" is not "JavaScript".
        var worker = await factory.NewUserClientAsync();
        var found = await SearchAsync(worker, "keywords=Senior%20Backend%20Engineer");
        Assert.Equal(["Backend Engineer II", "Senior Backend Engineer", "Senior Senior Backend Engineer"], found.Select(j => j["title"]!.GetValue<string>()));
        Assert.Equal([true, true, false], found.Select(j => j["fromEmployer"]!.GetValue<bool>()));
        Assert.Equal(("Contoso Mutual careers", "https://boards.example/contoso/2/apply", "Contoso Mutual"),
            (found[0]["source"]!.GetValue<string>(), found[0]["applyUrl"]!.GetValue<string>(), found[0]["company"]!.GetValue<string>()));
        Assert.DoesNotContain(await SearchAsync(worker, "keywords=Java%20Developer"), j => j["fromEmployer"]!.GetValue<bool>());
        // The filters of the search hold for them too: where, working from home, and when it was posted.
        Assert.Equal(["Backend Engineer II"], (await SearchAsync(worker, "keywords=Backend%20Engineer&remote=true")).Where(j => j["fromEmployer"]!.GetValue<bool>()).Select(j => j["title"]!.GetValue<string>()));
        Assert.Equal(["Backend Engineer II", "Senior Backend Engineer"], (await SearchAsync(worker, "keywords=Backend%20Engineer&location=Chicago%2C%20IL")).Where(j => j["fromEmployer"]!.GetValue<bool>()).Select(j => j["title"]!.GetValue<string>()));
        Assert.DoesNotContain(await SearchAsync(worker, "keywords=Backend%20Engineer&location=Dallas%2C%20TX&posted=today"), j => j["fromEmployer"]!.GetValue<bool>());

        // An employer's job stays up for weeks. A search for the past day shows none of these, and says how many
        // are open whenever they were posted, so the page can offer them.
        var today = await (await worker.GetAsync("/api/v1/job-search?keywords=Backend%20Engineer&posted=today")).ReadJsonAsync();
        Assert.DoesNotContain(today["items"]!.AsArray(), j => j!["fromEmployer"]!.GetValue<bool>());
        Assert.Equal(2, today["employerJobsOpen"]!.GetValue<int>());
        Assert.Equal(2, (await (await worker.GetAsync("/api/v1/job-search?keywords=Backend%20Engineer&posted=all")).ReadJsonAsync())["employerJobsOpen"]!.GetValue<int>());

        // They are shown when the service has nothing to give: it is down, or the account's searches are used up.
        factory.Jobs.Fail = true;
        Assert.Equal(["Account Executive"], (await SearchAsync(worker, "keywords=Account%20Executive")).Select(j => j["title"]!.GetValue<string>()));
        factory.Jobs.Fail = false;

        // The next reading follows the board: a changed job is updated, one it no longer lists is closed.
        factory.Boards.Boards["greenhouse/contoso-test"] = [Job("1", "Staff Backend Engineer"), Job("3", "Account Executive"), Job("6", "Backend Engineer, Payments")];
        var second = await ReadAsync(owner, id);
        Assert.Equal(3, second["activeJobs"]!.GetValue<int>());
        Assert.Equal(["Staff Backend Engineer", "Backend Engineer, Payments"], (await SearchAsync(worker, "keywords=Backend%20Engineer&posted=all&remote=false&location=Chicago")).Where(j => j["fromEmployer"]!.GetValue<bool>()).Select(j => j["title"]!.GetValue<string>()).Order().Reverse());
        Assert.Equal((6, 3), await factory.WithDbAsync(async db =>
        {
            var jobs = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.ToListAsync(db.Set<CareerStudio.Modules.Jobs.DataObjects.InventoryJob>().Where(j => j.Company == "Contoso Mutual"));
            return (jobs.Count, jobs.Count(j => !j.Active && j.ClosedAt != null));
        }));

        // A board that cannot be read, or that suddenly lists nothing, closes nothing: not knowing is not closed.
        factory.Boards.Down.Add("contoso-test");
        var failed = await ReadAsync(owner);
        Assert.Equal(3, failed["activeJobs"]!.GetValue<int>());
        Assert.Equal("The board answered 500.", failed["items"]!.AsArray().Single(e => e!["id"]!.GetValue<string>() == id)!["lastError"]!.GetValue<string>());
        factory.Boards.Down.Clear();
        factory.Boards.Boards["greenhouse/contoso-test"] = [];
        var empty = await ReadAsync(owner);
        Assert.Equal(3, empty["activeJobs"]!.GetValue<int>());
        Assert.Contains("listed no jobs", empty["items"]!.AsArray().Single(e => e!["id"]!.GetValue<string>() == id)!["lastError"]!.GetValue<string>());

        // Switched off, its jobs are kept but no longer shown.
        Assert.Equal(HttpStatusCode.OK, (await owner.PutAsJsonAsync($"{Url}/employers/{id}", new { enabled = false })).StatusCode);
        Assert.DoesNotContain(await SearchAsync(worker, "keywords=Backend%20Engineer"), j => j["fromEmployer"]!.GetValue<bool>());
    }
}

/// <summary>The acquisition engine (ADR 0050): partial readings, failures, discovery and the Control Center, on a database of their own.</summary>
public class JobAcquisitionTests(JobInventoryFactory factory) : IClassFixture<JobInventoryFactory>
{
    private const string Url = JobInventoryTests.Url;
    private static BoardJob Job(string id, string title, string? place = "Chicago, IL", bool remote = false) => JobInventoryTests.Job(id, title, place, remote);
    private static Task<JsonObject> ReadAsync(HttpClient owner, string? employerId = null) => JobInventoryTests.ReadAsync(owner, employerId);
    private static Task<List<JsonNode>> SearchAsync(HttpClient client, string query) => JobInventoryTests.SearchAsync(client, query);

    [Fact]
    public async Task A_board_read_only_in_part_closes_nothing_and_one_that_keeps_failing_leaves_its_jobs_unverified_not_closed()
    {
        var owner = await factory.NewUserClientAsync();
        var added = await (await owner.PostAsJsonAsync($"{Url}/employers", new { name = "Fabrikam Health", ats = "smartrecruiters", boardId = "fabrikam-part" })).ReadJsonAsync();
        var id = added["items"]!.AsArray().Single(e => e!["boardId"]!.GetValue<string>() == "fabrikam-part")!["id"]!.GetValue<string>();
        Assert.Equal(HttpStatusCode.OK, (await owner.PutAsJsonAsync($"{Url}/employers/{id}", new { enabled = true })).StatusCode);
        factory.Boards.Boards["smartrecruiters/fabrikam-part"] = [Job("11", "Nurse Practitioner"), Job("12", "Nurse Practitioner"), Job("13", "Medical Assistant", "Remote - US", remote: true)];

        var first = await ReadAsync(owner, id);
        var row = Employer(first, id);
        Assert.Equal(3, row["activeJobs"]!.GetValue<int>());
        // Read on the schedule again in six hours.
        Assert.InRange((row["nextRunAt"]!.GetValue<DateTime>() - DateTime.UtcNow).TotalHours, 5.9, 6.1);
        // Two listings of one job (one employer, one title, one town) are counted once and shown once.
        var metrics = await (await owner.GetAsync($"{Url}/metrics")).ReadJsonAsync();
        Assert.True(metrics["uniqueActiveJobs"]!.GetValue<int>() < metrics["activeJobs"]!.GetValue<int>());
        Assert.True(metrics["duplicateRate"]!.GetValue<double>() > 0);
        var worker = await factory.NewUserClientAsync();
        Assert.Single(await SearchAsync(worker, "keywords=Nurse%20Practitioner&posted=all"), j => j["fromEmployer"]!.GetValue<bool>());

        // A reading that stops short of the end of the board closes nothing, even of what it did not see.
        factory.Boards.Incomplete.Add("fabrikam-part");
        factory.Boards.Boards["smartrecruiters/fabrikam-part"] = [Job("11", "Nurse Practitioner")];
        Assert.Equal(3, Employer(await ReadAsync(owner, id), id)["activeJobs"]!.GetValue<int>());
        Assert.Equal(0, await factory.WithDbAsync(db => Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.CountAsync(
            db.Set<CareerStudio.Modules.Jobs.DataObjects.InventoryJob>().Where(j => j.Company == "Fabrikam Health" && !j.Active))));
        factory.Boards.Incomplete.Clear();
        factory.Boards.Boards["smartrecruiters/fabrikam-part"] = [Job("11", "Nurse Practitioner"), Job("12", "Nurse Practitioner"), Job("13", "Medical Assistant", "Remote - US", remote: true)];
        await ReadAsync(owner, id);

        // Failing: tried again in an hour, then two, then four. Its jobs stay open until the third failure in a
        // row, when they are marked unverified; none is ever closed for it.
        factory.Boards.Down.Add("fabrikam-part");
        var hours = new List<double>();
        for (var i = 0; i < 3; i++)
        {
            var failed = Employer(await ReadAsync(owner, id), id);
            hours.Add(Math.Round((failed["nextRunAt"]!.GetValue<DateTime>() - DateTime.UtcNow).TotalHours));
            Assert.Equal(i + 1, failed["consecutiveFailures"]!.GetValue<int>());
        }
        Assert.Equal([1d, 2d, 4d], hours);
        async Task<(int Active, int Unverified, int Closed)> StatesAsync() => await factory.WithDbAsync(async db =>
        {
            var mine = await Microsoft.EntityFrameworkCore.EntityFrameworkQueryableExtensions.ToListAsync(db.Set<CareerStudio.Modules.Jobs.DataObjects.InventoryJob>().Where(j => j.Company == "Fabrikam Health"));
            return (mine.Count(j => j.Status == "active"), mine.Count(j => j.Status == "unverified"), mine.Count(j => j.Status == "closed"));
        });
        Assert.Equal((0, 3, 0), await StatesAsync());
        Assert.True((await (await owner.GetAsync($"{Url}/metrics")).ReadJsonAsync())["unverifiedJobs"]!.GetValue<int>() >= 3);
        // Still found by a search: not known to be closed.
        Assert.Single(await SearchAsync(worker, "keywords=Medical%20Assistant&posted=all"), j => j["fromEmployer"]!.GetValue<bool>());

        // The first reading that works makes them active again.
        factory.Boards.Down.Clear();
        var back = Employer(await ReadAsync(owner, id), id);
        Assert.Equal(0, back["consecutiveFailures"]!.GetValue<int>());
        Assert.Equal((3, 0, 0), await StatesAsync());
    }

    [Fact]
    public async Task Discovery_checks_the_directory_against_each_system_keeps_only_boards_that_name_the_employer_and_adds_them_switched_off()
    {
        var owner = await factory.NewUserClientAsync();
        var directory = CareerStudio.Modules.Jobs.BusinessObjects.EmployerDirectory.All;
        var oscar = directory.Single(e => e.Name == "Oscar Health");
        var lyra = directory.Single(e => e.Name == "Lyra Health");
        var archer = directory.Single(e => e.Name == "Archer Aviation");
        factory.Boards.Identities[$"greenhouse/{oscar.Slugs[0]}"] = new(true, 12, "Oscar Health");
        factory.Boards.Identities[$"lever/{lyra.Slugs[0]}"] = new(true, 30, null);
        // A board by the name, but another employer's: never taken for this one.
        factory.Boards.Identities[$"greenhouse/{archer.Slugs[0]}"] = new(true, 1, "Archer Veterinary Clinic");
        // A board with no jobs is not a find.
        factory.Boards.Identities["smartrecruiters/Equinox"] = new(false, 0, null);

        var started = await owner.PostAsync($"{Url}/discover", null);
        Assert.Equal(HttpStatusCode.Accepted, started.StatusCode);
        JsonObject state = await (await owner.GetAsync(Url)).ReadJsonAsync();
        for (var i = 0; i < 400 && state["discovery"]!["running"]!.GetValue<bool>(); i++)
        {
            await Task.Delay(25);
            state = await (await owner.GetAsync(Url)).ReadJsonAsync();
        }
        var progress = state["discovery"]!;
        Assert.False(progress["running"]!.GetValue<bool>());
        Assert.Equal(directory.Count, progress["candidates"]!.GetValue<int>());
        Assert.Equal(0, progress["pending"]!.GetValue<int>());
        Assert.Equal(2, progress["validated"]!.GetValue<int>());
        Assert.Equal(directory.Count - 2, progress["notFound"]!.GetValue<int>());
        Assert.Equal(1, progress["nameMismatches"]!.GetValue<int>());

        var items = state["items"]!.AsArray();
        var o = items.Single(e => e!["name"]!.GetValue<string>() == "Oscar Health")!;
        var l = items.Single(e => e!["name"]!.GetValue<string>() == "Lyra Health")!;
        Assert.Equal(("greenhouse", false, true, "discovery", "Healthcare"), (o["ats"]!.GetValue<string>(), o["enabled"]!.GetValue<bool>(), o["nameConfirmed"]!.GetValue<bool>(), o["origin"]!.GetValue<string>(), o["industry"]!.GetValue<string>()));
        Assert.Equal(("lever", false, false), (l["ats"]!.GetValue<string>(), l["enabled"]!.GetValue<bool>(), l["nameConfirmed"]!.GetValue<bool>()));
        Assert.DoesNotContain(items, e => e!["name"]!.GetValue<string>() == "Archer Aviation");

        // Everything has been checked: another run has nothing to do.
        await (await owner.PostAsync($"{Url}/discover", null)).AssertProblemAsync(HttpStatusCode.Conflict, "nothing_to_discover");

        // Switching on "only the confirmed ones" leaves a board whose system does not say whose it is for the owner to check.
        var on = await (await owner.PutAsJsonAsync($"{Url}/employers", new { enabled = true, confirmedOnly = true })).ReadJsonAsync();
        Assert.True(on["items"]!.AsArray().Single(e => e!["name"]!.GetValue<string>() == "Oscar Health")!["enabled"]!.GetValue<bool>());
        Assert.False(on["items"]!.AsArray().Single(e => e!["name"]!.GetValue<string>() == "Lyra Health")!["enabled"]!.GetValue<bool>());
    }

    [Fact]
    public async Task The_control_center_counts_what_is_kept_and_says_a_price_it_was_not_given_is_unknown()
    {
        var owner = await factory.NewUserClientAsync();
        var metrics = await (await owner.GetAsync($"{Url}/metrics")).ReadJsonAsync();
        foreach (var name in new[] { "activeJobs", "uniqueActiveJobs", "relevantActiveJobs", "new24h", "closed7d", "employers", "dueNow" })
            Assert.True(metrics[name]!.GetValue<int>() >= 0, name);
        Assert.Equal("US", metrics["country"]!.GetValue<string>());
        Assert.Equal([100, 500, 1000], metrics["discoveryStages"]!.AsArray().Select(n => n!.GetValue<int>()));
        Assert.Equal(["greenhouse", "lever", "ashby", "smartrecruiters", "usajobs", "hackernews"], metrics["sources"]!.AsArray().Select(s => s!["system"]!.GetValue<string>()));
        var cost = metrics["cost"]!;
        Assert.Equal(10m, cost["budgetUsd"]!.GetValue<decimal>());
        // The boards cost nothing; the listings service's price was never entered here, so once it has been used
        // what was spent is not known, and is not made up.
        if (cost["paidRequests"]!.GetValue<int>() > 0)
        {
            Assert.False(cost["priceKnown"]!.GetValue<bool>());
            Assert.Null(cost["spentUsd"]);
            Assert.Null(cost["perUniqueRelevantJobUsd"]);
        }
        else Assert.Equal(0m, cost["spentUsd"]!.GetValue<decimal>());
    }

    private static JsonNode Employer(JsonObject state, string id) => state["items"]!.AsArray().Single(e => e!["id"]!.GetValue<string>() == id)!;
}
