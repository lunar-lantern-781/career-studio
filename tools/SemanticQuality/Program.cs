// Tools for finding jobs by meaning (ADR 0056), run by hand against the development database. Not part of any normal run.
//
//   estimate                    how many jobs wait for numbers, and what sending them would cost
//   fill [max] [--batch n]      send waiting jobs (at most max, in batches of n) and print the tokens and cost counted
//   calibrate                   every candidate for each search with its distance, to choose the closeness limit
//   quality [--limit x]         today's top 10 against the new top 10 for each search, as blind pairs, to be judged by someone else
//   roc                         for searches with word results: how many of those jobs fall within each distance, and how many others do
//   neighbours [--queries f]    each search's 40 nearest jobs by the combined score, marked exact or not, to choose the limits
//   timing                      how long a search takes by words and with meaning
//
// Only public job postings are sent: nothing about any person. The key is read from user secrets and never printed.
using System.Diagnostics;
using System.Globalization;
using System.Text;
using System.Text.Json;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Jobs.ExternalServices;
using CareerStudio.Modules.Jobs.Managers;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.Data.SqlTypes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

CultureInfo.DefaultThreadCurrentCulture = CultureInfo.InvariantCulture;
var command = args.FirstOrDefault() ?? "";
string Option(string name, string fallback) => args.SkipWhile(a => a != name).Skip(1).FirstOrDefault() ?? fallback;

var repo = AppContext.BaseDirectory;
while (repo is not null && !File.Exists(Path.Combine(repo, "CareerStudio.slnx"))) repo = Path.GetDirectoryName(repo);
if (repo is null) { Console.Error.WriteLine("Run this from inside the repository."); return 1; }
var quality = Path.Combine(repo, ".squadwright", "sprints", "sprint-05", "quality");
Directory.CreateDirectory(quality);

var overrides = new Dictionary<string, string?>();
if (command == "calibrate") { overrides["JobSemantic:MaxDistance"] = "2"; overrides["JobSemantic:MaxExtraResults"] = "100"; }
if (command == "fill" && args.Contains("--batch")) overrides["JobSemantic:BatchSize"] = Option("--batch", "50");
if (command is "quality" or "timing" && args.Contains("--limit")) overrides["JobSemantic:MaxDistance"] = Option("--limit", "0.5");
if (command is "quality" or "timing" && args.Contains("--band")) overrides["JobSemantic:Band"] = Option("--band", "0.06");
var config = new ConfigurationBuilder()
    .AddJsonFile(Path.Combine(repo, "src", "CareerStudio.Api", "appsettings.json"), optional: true)
    .AddJsonFile(Path.Combine(repo, "src", "CareerStudio.Api", "appsettings.Development.json"), optional: true)
    .AddUserSecrets(typeof(Tool).Assembly)
    .AddEnvironmentVariables()
    .AddInMemoryCollection(overrides)
    .Build();

var services = new ServiceCollection();
services.AddLogging(b => b.AddSimpleConsole(o => o.SingleLine = true).SetMinimumLevel(LogLevel.Warning));
services.AddCareerStudioCore(config);
services.AddScoped<ICurrentUser, Tool>();
await using var provider = services.BuildServiceProvider();
await using var scope = provider.CreateAsyncScope();
var sp = scope.ServiceProvider;
var db = sp.GetRequiredService<CareerStudioDbContext>();
var semantic = sp.GetRequiredService<IOptions<JobSemanticOptions>>().Value;
var ct = CancellationToken.None;

switch (command)
{
    case "estimate": return await Estimate();
    case "fill": return await Fill(int.TryParse(args.ElementAtOrDefault(1), out var max) ? max : int.MaxValue);
    case "calibrate": return await Calibrate();
    case "quality": return await Quality();
    case "roc": return await Roc();
    case "neighbours": return await Neighbours();
    case "wordcheck": return await WordCheck();
    case "phases": return await Phases();
    case "likeness": return await Likeness();
    case "snapshot": return await Snapshot();
    case "diff": return Diff();
    case "show": return await Show();
    case "timing": return await Timing();
    default:
        Console.Error.WriteLine("Commands: estimate | fill [max] [--batch n] | calibrate | quality [--limit x] | timing");
        return 1;
}

double Cost(long tokens) => (double)(tokens * semantic.PricePerMillionTokensUsd / 1_000_000m);

async Task<int> Estimate()
{
    var manager = sp.GetRequiredService<JobSemanticManager>();
    var waiting = await manager.WaitingAsync(ct);
    long chars = 0; var counted = 0;
    // Streamed in pages, so the descriptions are never all in memory at once.
    var country = sp.GetRequiredService<IOptions<JobInventoryOptions>>().Value.Country.Trim().ToUpperInvariant();
    var ids = await db.Set<InventoryJob>().AsNoTracking().Where(j => j.Active && db.Set<Employer>().Any(e => e.Id == j.EmployerId && e.Enabled)
        && (country.Length != 2 || j.Country == null || j.Country == country) && !db.Set<JobEmbedding>().Any(e => e.JobId == j.Id && e.Model == semantic.Model)).Select(j => j.Id).ToListAsync(ct);
    foreach (var page in ids.Chunk(200))
    {
        var rows = await db.Set<InventoryJob>().AsNoTracking().Where(j => page.Contains(j.Id)).Select(j => new { j.Title, j.Department, j.Description, j.Country }).ToListAsync(ct);
        foreach (var r in rows) { chars += JobEmbeddingText.Of(r.Title, r.Department, r.Description, semantic.TextChars).Length; counted++; }
    }
    Console.WriteLine($"Waiting (same eligibility as search: open, employer on, country): {waiting} by the filler's own count; {counted} read here.");
    Console.WriteLine($"Characters to send: {chars:N0} (cut to {semantic.TextChars} each).");
    Console.WriteLine($"Tokens, at 4 characters a token: {chars / 4:N0}; at 3 (what the allowance reserves): {chars / 3:N0}.");
    Console.WriteLine($"Cost at ${semantic.PricePerMillionTokensUsd}/million: ${Cost(chars / 4):F4} (likely) to ${Cost(chars / 3):F4} (reserved). Monthly limit ${semantic.MonthlyBudgetUsd}.");
    return 0;
}

async Task<int> Fill(int maxJobs)
{
    var manager = sp.GetRequiredService<JobSemanticManager>();
    var budget = sp.GetRequiredService<JobEmbeddingBudget>();
    long usedBefore = await budget.UsedAsync(ct);
    int sent = 0, unchanged = 0, removed = 0; long tokens = 0; var rounds = 0; var failures = 0; var watch = Stopwatch.StartNew();
    while (sent < maxJobs)
    {
        var result = await manager.FillAsync(ct);
        rounds++; sent += result.Sent; unchanged += result.Unchanged; removed += result.Removed; tokens += result.Tokens;
        if (result.Sent > 0 && rounds % 10 == 0) Console.WriteLine($"  round {rounds}: {sent} jobs, {tokens:N0} tokens, ${Cost(tokens):F4}");
        // The service limits tokens a minute: after a refusal wait a minute and try again, a few times; between rounds, keep under the limit.
        if (result.State is FillState.Failed && ++failures <= 5) { Console.WriteLine($"  the service refused; waiting a minute (try {failures} of 5)"); await Task.Delay(TimeSpan.FromSeconds(65), ct); continue; }
        if (result.State is not FillState.More) { Console.WriteLine($"Stopped: {result.State}."); break; }
        failures = 0;
        await Task.Delay(semantic.PauseMilliseconds, ct);
    }
    Console.WriteLine($"Sent {sent} jobs ({unchanged} unchanged, {removed} removed) in {rounds} rounds, {watch.Elapsed.TotalSeconds:F1}s.");
    Console.WriteLine($"Tokens counted by OpenAI: {tokens:N0}; cost ${Cost(tokens):F4}. Month so far (reserved, then settled): {await budget.UsedAsync(ct):N0} tokens (was {usedBefore:N0}), limit {semantic.MonthlyTokenLimit:N0}.");
    Console.WriteLine($"Rows now: {await db.Set<JobEmbedding>().CountAsync(ct)}; still waiting: {await manager.WaitingAsync(ct)}.");
    return 0;
}

static Guid IdOf(string listingId) => Guid.ParseExact(listingId[3..], "N");

async Task<Dictionary<Guid, double>> DistancesAsync(IEnumerable<JobListing> listings, string words)
{
    var vector = await sp.GetRequiredService<JobQueryEmbedder>().EmbedAsync(words, ct);
    if (vector is null) return [];
    var near = new SqlVector<float>(vector);
    var ids = listings.Select(l => IdOf(l.Id)).ToList();
    return (await db.Set<JobEmbedding>().AsNoTracking().Where(e => ids.Contains(e.JobId)).Select(JobMeaning.Scored(near, near)).ToListAsync(ct)).ToDictionary(x => x.JobId, x => x.Distance);
}

// A line is the job title, and may go on with "| place" and "| remote" (a place, and working from home).
(string Title, string? Place, bool Remote) Parse(string line)
{
    var parts = line.Split('|', StringSplitOptions.TrimEntries);
    return (parts[0], parts.Length > 1 && parts[1].Length > 0 && parts[1] != "remote" ? parts[1] : null, parts.Skip(1).Contains("remote"));
}

List<string> Queries() => [.. File.ReadAllLines(Path.Combine(quality, Option("--queries", "queries.txt"))).Select(l => l.Trim()).Where(l => l.Length > 0)];

async Task<int> Calibrate()
{
    var inventory = sp.GetRequiredService<JobInventoryManager>();
    var csv = new StringBuilder("query,kind,rank,distance,title,company\n");
    var words = new List<double>(); var meaning = new List<double>();
    foreach (var q in Queries())
    {
        var (found, _) = await inventory.FindAsync(q, null, false, "all", ct, null, byMeaning: true);
        var distances = await DistancesAsync(found, q);
        var rank = 0;
        foreach (var j in found)
        {
            var d = distances.TryGetValue(IdOf(j.Id), out var x) ? x : double.NaN;
            (j.ByMeaning ? meaning : words).Add(d);
            csv.AppendLine($"\"{q}\",{(j.ByMeaning ? "meaning" : "words")},{++rank},{d:F4},\"{Clean(j.Title)}\",\"{Clean(j.Company)}\"");
        }
        Console.WriteLine($"{q,-36} words {found.Count(j => !j.ByMeaning),3}  by meaning {found.Count(j => j.ByMeaning),3}");
    }
    File.WriteAllText(Path.Combine(quality, "calibration.csv"), csv.ToString());
    string Quantiles(List<double> v)
    {
        var s = v.Where(d => !double.IsNaN(d)).Order().ToList();
        return s.Count == 0 ? "none" : $"n={s.Count} min {s[0]:F3} p10 {s[(int)(s.Count * 0.1)]:F3} p25 {s[(int)(s.Count * 0.25)]:F3} median {s[s.Count / 2]:F3} p75 {s[(int)(s.Count * 0.75)]:F3} p90 {s[(int)(s.Count * 0.9)]:F3} max {s[^1]:F3}";
    }
    Console.WriteLine($"Distance of jobs found by words:   {Quantiles(words)}");
    Console.WriteLine($"Distance of jobs found by meaning: {Quantiles(meaning)}");
    return 0;
}

static string Clean(string? text) => (text ?? "").Replace("\"", "'").Replace("\n", " ").Trim();

static string Line(JobListing j) => $"{Clean(j.Title)} | {Clean(j.Company)} | {(string.IsNullOrWhiteSpace(j.Location) ? (j.Remote ? "Remote" : "-") : Clean(j.Location))}";

/// <summary>The page's default order (newest first, a listing with no date last), which is what a person sees at the top.</summary>
static List<JobListing> AsSeen(IEnumerable<JobListing> found) => [.. found.OrderByDescending(j => j.PostedAt ?? DateTime.MinValue)];

async Task<int> Quality()
{
    var inventory = sp.GetRequiredService<JobInventoryManager>();
    var rng = new Random(int.Parse(Option("--seed", "20261227"))); // fixed: the same A/B order every run
    var pairsFile = Option("--pairs", "pairs.md"); var keyFile = Option("--key", "key.json");
    var pairs = new StringBuilder("# Blind pairs: today's search against the search by meaning\n\n"
        + "For each search, read List A and List B and say which gives the better ten jobs for that search, or that they are the same, or that one is clearly worse.\n"
        + "Each line is: title | company | place. Lists are the top ten as the page shows them: the exact matches newest first, then similar roles, closest first.\n\n");
    var key = new List<object>();
    var n = 0;
    void Print(string heading, List<JobListing> list)
    {
        pairs.AppendLine(heading);
        foreach (var j in list) pairs.AppendLine($"- {Line(j)}");
        if (list.Count == 0) pairs.AppendLine("- (nothing found)");
        pairs.AppendLine();
    }
    foreach (var q in Queries())
    {
        n++;
        var (title, place, remote) = Parse(q);
        var (old, _) = await inventory.FindAsync(title, place, remote, "all", ct);
        var (current, _) = await inventory.FindAsync(title, place, remote, "all", ct, null, byMeaning: true);
        var today = AsSeen(old).Take(10).ToList();
        // As the page shows it: exact matches first (newest first), then the similar ones in a group of their own, closest first.
        var fresh = AsSeen(current.Where(j => !j.ByMeaning)).Concat(current.Where(j => j.ByMeaning)).Take(10).ToList();
        var swap = rng.Next(2) == 1;
        var (a, b) = swap ? (fresh, today) : (today, fresh);
        pairs.AppendLine($"## Search {n:00}: {title}{(place is null ? "" : " in " + place)}{(remote ? " (remote)" : "")}\n");
        Print("**List A**", a);
        Print("**List B**", b);
        var distances = await DistancesAsync(current.Where(j => j.ByMeaning), title);
        key.Add(new
        {
            search = n, words = q, todayIs = swap ? "B" : "A", newIs = swap ? "A" : "B",
            identical = today.Select(j => j.Id).SequenceEqual(fresh.Select(j => j.Id)),
            todayCount = old.Count, newCount = current.Count, foundByMeaningTotal = current.Count(j => j.ByMeaning),
            foundByMeaningInNewTop10 = fresh.Count(j => j.ByMeaning),
            meaningInTop10 = fresh.Where(j => j.ByMeaning).Select(j => new { title = Clean(j.Title), distance = Math.Round(distances.GetValueOrDefault(IdOf(j.Id), double.NaN), 3) }),
        });
        Console.WriteLine($"{n:00} {q,-36} today {old.Count,3}  new {current.Count,3}  similar {current.Count(j => j.ByMeaning),2}  in new top 10: {fresh.Count(j => j.ByMeaning)}");
    }
    File.WriteAllText(Path.Combine(quality, pairsFile), pairs.ToString());
    File.WriteAllText(Path.Combine(quality, keyFile), JsonSerializer.Serialize(new { limit = semantic.MaxDistance, band = semantic.Band, titleWeight = JobMeaning.TitleWeight, model = semantic.Model, searches = key }, new JsonSerializerOptions { WriteIndented = true }));
    Console.WriteLine($"Wrote {pairsFile} and {keyFile} to {quality} (limit {semantic.MaxDistance}, band {semantic.Band}). Do not read the key before judging.");
    return 0;
}

async Task<int> Neighbours()
{
    var inventory = sp.GetRequiredService<JobInventoryManager>();
    var embedder = sp.GetRequiredService<JobQueryEmbedder>();
    var csv = new StringBuilder("query,exactCount,rank,exact,distance,title,company\n");
    foreach (var q in Queries())
    {
        var (old, _) = await inventory.FindAsync(q, null, false, "all", ct);
        var exact = old.Select(j => IdOf(j.Id)).ToHashSet();
        var vector = await embedder.EmbedAsync(q, ct);
        if (vector is null) continue;
        var near = new SqlVector<float>(vector);
        var top = await (from s in db.Set<JobEmbedding>().Select(JobMeaning.Scored(near, near))
                         join j in db.Set<InventoryJob>() on s.JobId equals j.Id
                         where j.Active && db.Set<Employer>().Any(e => e.Id == j.EmployerId && e.Enabled) && (j.Country == null || j.Country == "US")
                         orderby s.Distance select new { j.Id, j.Title, j.Company, s.Distance }).Take(40).AsNoTracking().ToListAsync(ct);
        var rank = 0;
        foreach (var t in top) csv.AppendLine($"\"{q}\",{old.Count},{++rank},{(exact.Contains(t.Id) ? 1 : 0)},{t.Distance:F4},\"{Clean(t.Title)}\",\"{Clean(t.Company)}\"");
    }
    File.WriteAllText(Path.Combine(quality, "neighbours.csv"), csv.ToString());
    Console.WriteLine("Wrote neighbours.csv");
    return 0;
}

// The word search was rewritten to read titles in one request: its answer must be what asking for each word on its own gave.
async Task<int> WordCheck()
{
    var inventory = sp.GetRequiredService<JobInventoryManager>();
    var bad = 0;
    foreach (var line in Queries().Concat(File.ReadAllLines(Path.Combine(quality, "queries-2.txt"))))
    {
        var (title, _, _) = Parse(line);
        var words = JobInventoryManager.TitleWords(title);
        if (words.Count == 0) continue;
        var scores = new Dictionary<Guid, int>();
        foreach (var word in words)
            foreach (var hit in await db.Set<InventoryJob>().AsNoTracking().Where(j => j.Active && db.Set<Employer>().Any(e => e.Id == j.EmployerId && e.Enabled) && (j.Country == null || j.Country == "US") && j.Title.Contains(word))
                         .OrderByDescending(j => j.PostedAt).Select(j => new { j.Id, j.Title }).Take(5000).ToListAsync(ct))
                if (CareerStudio.Modules.Jobs.BusinessObjects.KeywordMatch.ContainsPhrase(hit.Title, word)) scores[hit.Id] = scores.GetValueOrDefault(hit.Id) + 1;
        var needed = words.Count <= 2 ? words.Count : words.Count - 1;
        var before = scores.Count(s => s.Value >= needed);
        var (_, open) = await inventory.FindAsync(title, null, false, "all", ct);
        if (before != open) { bad++; Console.WriteLine($"DIFFERENT {title}: one request per word {before}, now {open}"); }
    }
    Console.WriteLine(bad == 0 ? "Same counts for every search." : $"{bad} searches differ.");
    return 0;
}

// Where the time of one search goes: the vector comparison alone, the words alone, and both.
async Task<int> Phases()
{
    var inventory = sp.GetRequiredService<JobInventoryManager>();
    var embedder = sp.GetRequiredService<JobQueryEmbedder>();
    var vector = (await embedder.EmbedAsync("backend engineer", ct))!;
    var near = new SqlVector<float>(vector);
    for (var round = 0; round < 3; round++)
    {
        var a = Stopwatch.StartNew();
        var ids = await (from s in db.Set<JobEmbedding>().Select(JobMeaning.Scored(near, near))
                         join j in db.Set<InventoryJob>().Where(j => j.Active && db.Set<Employer>().Any(e => e.Id == j.EmployerId && e.Enabled) && (j.Country == null || j.Country == "US")) on s.JobId equals j.Id
                         where s.Distance <= 0.5 orderby s.Distance select new { j.Id, j.PostedAt, s.Distance }).Take(100).AsNoTracking().ToListAsync(ct);
        var b = Stopwatch.StartNew();
        var plain = await db.Set<JobEmbedding>().Select(JobMeaning.Scored(near, near)).Where(s => s.Distance <= 0.5).OrderBy(s => s.Distance).Take(100).ToListAsync(ct);
        var c = Stopwatch.StartNew();
        await inventory.FindAsync("backend engineer", null, false, "all", ct);
        var d = Stopwatch.StartNew();
        await inventory.FindAsync("backend engineer", null, false, "all", ct, null, byMeaning: true);
        Console.WriteLine($"vector query with joins {a.ElapsedMilliseconds - b.ElapsedMilliseconds} ms ({ids.Count} rows); vectors alone {b.ElapsedMilliseconds - c.ElapsedMilliseconds} ms ({plain.Count}); words {c.ElapsedMilliseconds - d.ElapsedMilliseconds} ms; words + meaning {d.ElapsedMilliseconds} ms");
    }
    return 0;
}

// Jobs like a job: for 30 jobs picked at random (a fixed seed), their nearest others by the combined score, to choose the limit for "jobs like this one".
async Task<int> Likeness()
{
    var rng = new Random(7);
    var ids = await db.Set<JobEmbedding>().Where(e => e.TitleVector != null).Select(e => e.JobId).ToListAsync(ct);
    var csv = new StringBuilder("source,rank,distance,title,company\n");
    foreach (var id in ids.OrderBy(_ => rng.Next()).Take(30))
    {
        var row = await db.Set<JobEmbedding>().AsNoTracking().FirstAsync(e => e.JobId == id, ct);
        var source = await db.Set<InventoryJob>().AsNoTracking().Select(j => new { j.Id, j.Title, j.Company }).FirstAsync(j => j.Id == id, ct);
        var top = await (from s in db.Set<JobEmbedding>().Where(e => e.JobId != id).Select(JobMeaning.Scored(row.TitleVector, row.Vector))
                         join j in db.Set<InventoryJob>() on s.JobId equals j.Id
                         where j.Active && db.Set<Employer>().Any(e => e.Id == j.EmployerId && e.Enabled) && (j.Country == null || j.Country == "US")
                         orderby s.Distance select new { j.Title, j.Company, s.Distance }).Take(12).AsNoTracking().ToListAsync(ct);
        var rank = 0;
        foreach (var t in top) csv.AppendLine($"\"{Clean(source.Title)} | {Clean(source.Company)}\",{++rank},{t.Distance:F4},\"{Clean(t.Title)}\",\"{Clean(t.Company)}\"");
    }
    File.WriteAllText(Path.Combine(quality, "likeness.csv"), csv.ToString());
    Console.WriteLine("Wrote likeness.csv");
    return 0;
}

// What the page would list first for each search, saved under a name so two settings can be compared: snapshot --name before.
async Task<int> Snapshot()
{
    var inventory = sp.GetRequiredService<JobInventoryManager>();
    var all = new Dictionary<string, List<string>>();
    foreach (var file in new[] { "queries.txt", "queries-2.txt" })
        foreach (var line in File.ReadAllLines(Path.Combine(quality, file)).Select(l => l.Trim()).Where(l => l.Length > 0))
        {
            var (title, place, remote) = Parse(line);
            var (found, _) = await inventory.FindAsync(title, place, remote, "all", ct, null, byMeaning: true);
            var top = AsSeen(found.Where(j => !j.ByMeaning)).Concat(found.Where(j => j.ByMeaning)).Take(10)
                .Select(j => $"{(j.ByMeaning ? "[similar] " : "")}{Clean(j.Title)} | {Clean(j.Company)} | {Clean(j.Location)}").ToList();
            all[(file == "queries.txt" ? "set 1" : "set 2") + ": " + line] = top;
        }
    File.WriteAllText(Path.Combine(quality, $"snapshot-{Option("--name", "x")}.json"), JsonSerializer.Serialize(all, new JsonSerializerOptions { WriteIndented = true }));
    Console.WriteLine($"Saved {all.Count} lists as snapshot-{Option("--name", "x")}.json (limit {semantic.MaxDistance}, band {semantic.Band}).");
    return 0;
}

int Diff()
{
    var before = JsonSerializer.Deserialize<Dictionary<string, List<string>>>(File.ReadAllText(Path.Combine(quality, "snapshot-before.json")))!;
    var after = JsonSerializer.Deserialize<Dictionary<string, List<string>>>(File.ReadAllText(Path.Combine(quality, "snapshot-after.json")))!;
    var md = new StringBuilder("# Changes of the last tuning: only the lists that changed\n\nBefore: limit 0.50, band 0.05, up to 10 added, similar jobs not made one per employer and title. After: see the settings in handoff-backend.md. The top ten as the page shows it; [similar] marks a job found by meaning.\n\n");
    int changed = 0, lost = 0, gained = 0;
    foreach (var (key, was) in before)
    {
        var now = after[key];
        if (was.SequenceEqual(now)) continue;
        changed++;
        var gone = was.Except(now).ToList(); var added = now.Except(was).ToList();
        lost += gone.Count(x => x.StartsWith("[similar]")); gained += added.Count(x => x.StartsWith("[similar]"));
        md.AppendLine($"## {key}\n\nBefore:"); foreach (var l in was) md.AppendLine($"- {l}");
        md.AppendLine("\nAfter:"); foreach (var l in now) md.AppendLine($"- {l}");
        md.AppendLine();
    }
    md.Insert(0, "");
    File.WriteAllText(Path.Combine(quality, "changes-3.md"), md.ToString());
    Console.WriteLine($"{changed} lists changed of {before.Count}; similar jobs dropped {lost}, similar jobs that took their place {gained}. Wrote changes-3.md.");
    return 0;
}

// Jobs found for one search with their place and whether they are marked remote: why a job passed the place filter.
async Task<int> Show()
{
    var inventory = sp.GetRequiredService<JobInventoryManager>();
    var (title, place, remote) = Parse(Option("--search", "Site Manager | Austin"));
    var (found, _) = await inventory.FindAsync(title, place, remote, "all", ct, null, byMeaning: true);
    var ids = found.Select(j => IdOf(j.Id)).ToList();
    var rows = await db.Set<InventoryJob>().AsNoTracking().Where(j => ids.Contains(j.Id)).Select(j => new { j.Id, j.Title, j.Location, j.Remote, j.WorkplaceType }).ToListAsync(ct);
    foreach (var j in found) { var r = rows.First(x => x.Id == IdOf(j.Id)); Console.WriteLine($"{(j.ByMeaning ? "similar" : "exact  ")} remote={r.Remote} workplace={r.WorkplaceType} | {Clean(r.Title)} | {Clean(r.Location)}"); }
    return 0;
}

async Task<int> Roc()
{
    var inventory = sp.GetRequiredService<JobInventoryManager>();
    var embedder = sp.GetRequiredService<JobQueryEmbedder>();
    double[] steps = [0.3, 0.35, 0.4, 0.425, 0.45, 0.475, 0.5, 0.525, 0.55, 0.6];
    var recall = steps.ToDictionary(t => t, _ => new List<double>());
    var others = steps.ToDictionary(t => t, _ => new List<int>());
    var used = 0;
    foreach (var q in Queries())
    {
        var (old, _) = await inventory.FindAsync(q, null, false, "all", ct);
        if (old.Count < 5) continue;
        var vector = await embedder.EmbedAsync(q, ct);
        if (vector is null) continue;
        var near = new SqlVector<float>(vector);
        var all = (await db.Set<JobEmbedding>().AsNoTracking().Select(JobMeaning.Scored(near, near)).ToListAsync(ct)).Select(x => new { x.JobId, D = x.Distance }).ToList();
        var positives = old.Select(j => IdOf(j.Id)).ToHashSet();
        used++;
        foreach (var t in steps)
        {
            recall[t].Add(all.Count(x => positives.Contains(x.JobId) && x.D <= t) / (double)positives.Count);
            others[t].Add(all.Count(x => !positives.Contains(x.JobId) && x.D <= t));
        }
    }
    Console.WriteLine($"{used} searches with at least 5 results by words. For each distance: the share of the jobs found by words that are within it (mean), and how many other jobs are (median, 90th percentile).");
    foreach (var t in steps)
    {
        var o = others[t].Order().ToList();
        Console.WriteLine($"  distance <= {t:F3}: words' jobs within {recall[t].Average():P0}; other jobs within: median {o[o.Count / 2]}, p90 {o[(int)(o.Count * 0.9)]}");
    }
    return 0;
}

async Task<int> Timing()
{
    var inventory = sp.GetRequiredService<JobInventoryManager>();
    var embedder = sp.GetRequiredService<IJobEmbedder>();
    var queries = Queries();
    long Ms(Stopwatch w) => w.ElapsedMilliseconds;
    var byWords = new List<long>(); var cold = new List<long>(); var warm = new List<long>(); var call = new List<long>();
    foreach (var q in queries)
    {
        for (var i = 0; i < 3; i++) { var w = Stopwatch.StartNew(); await inventory.FindAsync(q, null, false, "all", ct); byWords.Add(Ms(w)); }
        var c = Stopwatch.StartNew(); await inventory.FindAsync(q, null, false, "all", ct, null, byMeaning: true); cold.Add(Ms(c));
        for (var i = 0; i < 3; i++) { var w = Stopwatch.StartNew(); await inventory.FindAsync(q, null, false, "all", ct, null, byMeaning: true); warm.Add(Ms(w)); }
        var e = Stopwatch.StartNew(); await embedder.EmbedAsync([q + " " + Guid.NewGuid().ToString("N")[..4]], ct); call.Add(Ms(e));
    }
    static string Summary(List<long> v) { var s = v.Order().ToList(); return $"median {s[s.Count / 2]} ms, p90 {s[(int)(s.Count * 0.9)]} ms, max {s[^1]} ms (n={s.Count})"; }
    Console.WriteLine($"Words only (before):                 {Summary(byWords)}");
    Console.WriteLine($"With meaning, words new to the cache: {Summary(cold)}");
    Console.WriteLine($"With meaning, words in the cache:     {Summary(warm)}");
    Console.WriteLine($"One embedding call by itself:         {Summary(call)}");
    return 0;
}

/// <summary>The tool searches as nobody in particular: nothing here reads a person's data.</summary>
internal sealed class Tool : ICurrentUser
{
    public Guid UserId => Guid.Empty;
    public bool IsGuest => false;
}
