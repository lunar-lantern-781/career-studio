using System.Collections.Concurrent;
using System.Net;
using System.Text.Json;
using CareerStudio.Modules.Jobs.DataObjects;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Jobs.ExternalServices;

/// <summary>
/// One reading of a board: the jobs it lists, and whether that is all of them. A reading that is not complete
/// (more jobs than are taken, or a page that could not be read) closes nothing.
/// </summary>
public sealed record BoardReading(IReadOnlyList<BoardJob> Jobs, bool Complete, int Requests = 0, int Retries = 0);

/// <summary>What a system says about a board name: whether it is a board with jobs, and the employer it names, if it names one.</summary>
public sealed record BoardIdentity(bool Exists, int Jobs, string? CompanyName);

/// <summary>Requests and retries made during one reading, for the record of it.</summary>
public sealed class ReadingMeter
{
    private int _requests, _retries;
    public int Requests => _requests;
    public int Retries => _retries;
    internal void Request() => Interlocked.Increment(ref _requests);
    internal void Retry() => Interlocked.Increment(ref _retries);
}

/// <summary>
/// A hiring system that publishes employers' job boards through a documented interface (ADR 0050). Each one is
/// a connector: it knows its own addresses and answers, and gives back jobs in the one shape the rest of
/// Career Studio uses (<see cref="BoardJob"/>).
/// </summary>
public interface IJobSource
{
    /// <summary>One of <see cref="JobBoards.All"/>.</summary>
    string System { get; }
    /// <summary>The page a person would open to see the board.</summary>
    string PageFor(string board);
    /// <summary>
    /// Every job the board lists now. <paramref name="described"/> holds the ids already kept with their full
    /// description: a system that gives descriptions one job at a time need not ask for those again.
    /// </summary>
    Task<BoardReading> ReadAsync(string board, IReadOnlySet<string> described, ReadingMeter meter, CancellationToken ct);
    /// <summary>Whether the name is a board on this system with jobs, without keeping anything.</summary>
    Task<BoardIdentity> IdentifyAsync(string board, ReadingMeter meter, CancellationToken ct);
}

/// <summary>
/// The one way connectors ask for an answer: read up to a ceiling, a few tries with a growing wait between them
/// when the service is busy or briefly failing (and the wait it asks for, within reason), and a gap between
/// requests to the same service so none is asked in a burst. A board that does not exist is not asked again.
/// </summary>
public sealed class BoardHttp(HttpClient http, IOptions<JobInventoryOptions> options)
{
    private readonly JobInventoryOptions _options = options.Value;
    private static readonly ConcurrentDictionary<string, SemaphoreSlim> Gates = new(StringComparer.OrdinalIgnoreCase);
    private static readonly ConcurrentDictionary<string, DateTime> NextAllowed = new(StringComparer.OrdinalIgnoreCase);

    public async Task<JsonDocument> GetJsonAsync(string address, ReadingMeter meter, CancellationToken ct, IReadOnlyDictionary<string, string>? headers = null, int maxDepth = 32)
    {
        var tries = Math.Clamp(_options.Retries, 0, 6) + 1;
        for (var attempt = 1; ; attempt++)
        {
            await WaitTurnAsync(address, ct);
            meter.Request();
            TimeSpan? asked = null;
            try
            {
                using var request = new HttpRequestMessage(HttpMethod.Get, address);
                request.Headers.Accept.ParseAdd("application/json");
                // A service that asks for its own User-Agent (USAJobs: the registered email) is given exactly that.
                if (headers is null || !headers.ContainsKey("User-Agent")) request.Headers.UserAgent.ParseAdd("CareerStudio-job-reader/1.0");
                foreach (var (name, value) in headers ?? new Dictionary<string, string>())
                    request.Headers.TryAddWithoutValidation(name, value);
                using var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
                if (response.StatusCode == HttpStatusCode.NotFound) throw new JobBoardException("There is no board with that name.") { NotFound = true };
                if (response.StatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden)
                    throw new JobBoardException($"The service refused the request ({(int)response.StatusCode}). It is not asked again without access.");
                var busy = response.StatusCode == HttpStatusCode.TooManyRequests || (int)response.StatusCode >= 500;
                if (busy && attempt < tries)
                {
                    asked = response.Headers.RetryAfter?.Delta ?? (response.Headers.RetryAfter?.Date is { } at ? at - DateTimeOffset.UtcNow : null);
                    throw new RetryableException($"The board answered {(int)response.StatusCode}.");
                }
                if (!response.IsSuccessStatusCode) throw new JobBoardException($"The board answered {(int)response.StatusCode}.");
                return await ReadCappedAsync(response, maxDepth, ct);
            }
            catch (RetryableException) { }
            catch (HttpRequestException e) when (attempt < tries) { _ = e; }
            catch (TaskCanceledException) when (!ct.IsCancellationRequested && attempt < tries) { }
            catch (JobBoardException) { throw; }
            catch (JsonException e) { throw new JobBoardException("The board's answer could not be read.", e); }
            catch (HttpRequestException e) { throw new JobBoardException("The board could not be reached.", e); }
            catch (TaskCanceledException e) when (!ct.IsCancellationRequested) { throw new JobBoardException("The board took too long to answer.", e); }

            meter.Retry();
            await Task.Delay(Backoff(attempt, asked), ct);
        }
    }

    /// <summary>The wait before try <paramref name="attempt"/>+1: doubling from the base, with a little chance in it, or what the service asked for, up to half a minute.</summary>
    public TimeSpan Backoff(int attempt, TimeSpan? asked = null)
    {
        var baseMs = Math.Max(0, _options.RetryBaseMilliseconds);
        if (asked is { } wanted && wanted > TimeSpan.Zero) return wanted < TimeSpan.FromSeconds(30) ? wanted : TimeSpan.FromSeconds(30);
        var ms = baseMs * Math.Pow(2, attempt - 1) * (0.8 + Random.Shared.NextDouble() * 0.4);
        return TimeSpan.FromMilliseconds(Math.Min(ms, 30_000));
    }

    private async Task WaitTurnAsync(string address, CancellationToken ct)
    {
        var gap = Math.Max(0, _options.HostGapMilliseconds);
        if (gap == 0 || !Uri.TryCreate(address, UriKind.Absolute, out var uri)) return;
        var gate = Gates.GetOrAdd(uri.Host, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(ct);
        try
        {
            var wait = NextAllowed.GetValueOrDefault(uri.Host) - DateTime.UtcNow;
            if (wait > TimeSpan.Zero) await Task.Delay(wait, ct);
            NextAllowed[uri.Host] = DateTime.UtcNow.AddMilliseconds(gap);
        }
        finally { gate.Release(); }
    }

    private async Task<JsonDocument> ReadCappedAsync(HttpResponseMessage response, int maxDepth, CancellationToken ct)
    {
        // An answer is read up to a ceiling and no further, however long the board says it is.
        var ceiling = Math.Max(1, _options.MaxResponseMegabytes) * 1024L * 1024L;
        await using var stream = await response.Content.ReadAsStreamAsync(ct);
        using var kept = new MemoryStream();
        var buffer = new byte[81920];
        int read;
        while ((read = await stream.ReadAsync(buffer, ct)) > 0)
        {
            if (kept.Length + read > ceiling) throw new JobBoardException("The board's answer was too large to read.");
            kept.Write(buffer, 0, read);
        }
        kept.Position = 0;
        return await JsonDocument.ParseAsync(kept, new JsonDocumentOptions { MaxDepth = maxDepth }, ct);
    }

    private sealed class RetryableException(string message) : Exception(message);
}

public sealed class GreenhouseSource(BoardHttp http, IOptions<JobInventoryOptions> options) : IJobSource
{
    public string System => JobBoards.Greenhouse;
    public string PageFor(string board) => $"https://boards.greenhouse.io/{board}";

    public async Task<BoardReading> ReadAsync(string board, IReadOnlySet<string> described, ReadingMeter meter, CancellationToken ct)
    {
        using var doc = await http.GetJsonAsync($"https://boards-api.greenhouse.io/v1/boards/{board}/jobs?content=true", meter, ct);
        var all = JobBoardReader.Greenhouse(doc.RootElement).ToList();
        var max = Math.Max(1, options.Value.MaxJobsPerBoard);
        return new BoardReading(all.Take(max).ToList(), all.Count <= max, meter.Requests, meter.Retries);
    }

    public async Task<BoardIdentity> IdentifyAsync(string board, ReadingMeter meter, CancellationToken ct)
    {
        using var about = await http.GetJsonAsync($"https://boards-api.greenhouse.io/v1/boards/{board}", meter, ct);
        var name = about.RootElement.ValueKind == JsonValueKind.Object && about.RootElement.TryGetProperty("name", out var n) && n.ValueKind == JsonValueKind.String ? n.GetString() : null;
        using var jobs = await http.GetJsonAsync($"https://boards-api.greenhouse.io/v1/boards/{board}/jobs", meter, ct);
        var count = jobs.RootElement.ValueKind == JsonValueKind.Object && jobs.RootElement.TryGetProperty("jobs", out var list) && list.ValueKind == JsonValueKind.Array ? list.GetArrayLength() : 0;
        return new BoardIdentity(count > 0, count, name);
    }
}

public sealed class LeverSource(BoardHttp http, IOptions<JobInventoryOptions> options) : IJobSource
{
    private const int Page = 500;
    public string System => JobBoards.Lever;
    public string PageFor(string board) => $"https://jobs.lever.co/{board}";

    public async Task<BoardReading> ReadAsync(string board, IReadOnlySet<string> described, ReadingMeter meter, CancellationToken ct)
    {
        // This one answers in pages: ask until a page comes back short.
        var max = Math.Max(1, options.Value.MaxJobsPerBoard);
        var all = new List<BoardJob>();
        var complete = false;
        for (var skip = 0; skip < max; skip += Page)
        {
            using var doc = await http.GetJsonAsync($"https://api.lever.co/v0/postings/{board}?mode=json&limit={Page}&skip={skip}", meter, ct);
            if (doc.RootElement.ValueKind != JsonValueKind.Array) throw new JobBoardException("The board's answer was not a list of jobs.");
            all.AddRange(JobBoardReader.Lever(doc.RootElement));
            if (doc.RootElement.GetArrayLength() < Page) { complete = true; break; }
        }
        return new BoardReading(all.Take(max).ToList(), complete && all.Count <= max, meter.Requests, meter.Retries);
    }

    public async Task<BoardIdentity> IdentifyAsync(string board, ReadingMeter meter, CancellationToken ct)
    {
        using var doc = await http.GetJsonAsync($"https://api.lever.co/v0/postings/{board}?mode=json&limit=100", meter, ct);
        var count = doc.RootElement.ValueKind == JsonValueKind.Array ? doc.RootElement.GetArrayLength() : 0;
        // Lever's postings do not name the employer.
        return new BoardIdentity(count > 0, count, null);
    }
}

public sealed class AshbySource(BoardHttp http, IOptions<JobInventoryOptions> options) : IJobSource
{
    public string System => JobBoards.Ashby;
    public string PageFor(string board) => $"https://jobs.ashbyhq.com/{board}";

    public async Task<BoardReading> ReadAsync(string board, IReadOnlySet<string> described, ReadingMeter meter, CancellationToken ct)
    {
        using var doc = await http.GetJsonAsync($"https://api.ashbyhq.com/posting-api/job-board/{board}?includeCompensation=true", meter, ct);
        var all = JobBoardReader.Ashby(doc.RootElement).ToList();
        var max = Math.Max(1, options.Value.MaxJobsPerBoard);
        return new BoardReading(all.Take(max).ToList(), all.Count <= max, meter.Requests, meter.Retries);
    }

    public async Task<BoardIdentity> IdentifyAsync(string board, ReadingMeter meter, CancellationToken ct)
    {
        using var doc = await http.GetJsonAsync($"https://api.ashbyhq.com/posting-api/job-board/{board}", meter, ct);
        var count = doc.RootElement.ValueKind == JsonValueKind.Object && doc.RootElement.TryGetProperty("jobs", out var list) && list.ValueKind == JsonValueKind.Array ? list.GetArrayLength() : 0;
        // Ashby's board does not name the employer either.
        return new BoardIdentity(count > 0, count, null);
    }
}

/// <summary>
/// SmartRecruiters' public Posting API: a company's postings in pages of 100, each one's description asked for
/// separately. Descriptions are asked for only for postings not already kept with one, and only so many in one
/// reading; the rest come in the next readings. An unknown company is answered with an empty list, not a 404.
/// </summary>
public sealed class SmartRecruitersSource(BoardHttp http, IOptions<JobInventoryOptions> options) : IJobSource
{
    private const int Page = 100;
    public string System => JobBoards.SmartRecruiters;
    public string PageFor(string board) => $"https://jobs.smartrecruiters.com/{board}";

    public async Task<BoardReading> ReadAsync(string board, IReadOnlySet<string> described, ReadingMeter meter, CancellationToken ct)
    {
        var max = Math.Max(1, options.Value.MaxJobsPerBoard);
        var listed = new List<JsonElement>();
        var docs = new List<JsonDocument>();
        var complete = false;
        try
        {
            for (var offset = 0; offset < max; offset += Page)
            {
                var doc = await http.GetJsonAsync($"https://api.smartrecruiters.com/v1/companies/{board}/postings?limit={Page}&offset={offset}", meter, ct);
                docs.Add(doc);
                var (items, total) = JobBoardReader.SmartRecruitersPage(doc.RootElement);
                listed.AddRange(items);
                if (items.Count < Page || offset + items.Count >= total) { complete = true; break; }
            }
            var budget = Math.Max(0, options.Value.DetailsPerReading);
            var jobs = new List<BoardJob>();
            foreach (var item in listed.Take(max))
            {
                var id = JobBoardReader.TextOf(item, "id");
                string? description = null;
                string? apply = null;
                if (id is not null && !described.Contains(id) && budget > 0)
                {
                    budget--;
                    try
                    {
                        using var one = await http.GetJsonAsync($"https://api.smartrecruiters.com/v1/companies/{board}/postings/{Uri.EscapeDataString(id)}", meter, ct);
                        (description, apply) = JobBoardReader.SmartRecruitersDetail(one.RootElement);
                    }
                    catch (JobBoardException) { /* the posting is still listed; its description can come next time */ }
                }
                if (JobBoardReader.SmartRecruitersJob(item, board, description, apply) is { } job) jobs.Add(job);
            }
            return new BoardReading(jobs, complete && listed.Count <= max, meter.Requests, meter.Retries);
        }
        finally
        {
            foreach (var doc in docs) doc.Dispose();
        }
    }

    public async Task<BoardIdentity> IdentifyAsync(string board, ReadingMeter meter, CancellationToken ct)
    {
        using var doc = await http.GetJsonAsync($"https://api.smartrecruiters.com/v1/companies/{board}/postings?limit=1", meter, ct);
        var (items, total) = JobBoardReader.SmartRecruitersPage(doc.RootElement);
        var name = items.Count > 0 && items[0].TryGetProperty("company", out var c) && c.ValueKind == JsonValueKind.Object ? JobBoardReader.TextOf(c, "name") : null;
        return new BoardIdentity(total > 0, total, name);
    }
}

public sealed class UsaJobsOptions
{
    public const string Section = "UsaJobs";
    /// <summary>The free key USAJobs gives on registering at developer.usajobs.gov. Kept in secrets, never in a file.</summary>
    public string? ApiKey { get; set; }
    /// <summary>The email address the key was registered with: USAJobs asks for it as the User-Agent.</summary>
    public string? Email { get; set; }
    public bool IsConfigured => !string.IsNullOrWhiteSpace(ApiKey) && !string.IsNullOrWhiteSpace(Email);
}

/// <summary>
/// USAJobs, the United States government's official job site, through its documented Search API. One "board"
/// is either <c>all</c> (every open federal posting) or an agency's code. It needs a free key and the email it
/// was registered with; without them it says so and reads nothing.
/// </summary>
public sealed class UsaJobsSource(BoardHttp http, IOptions<JobInventoryOptions> options, IOptions<UsaJobsOptions> usaJobs) : IJobSource
{
    private const int Page = 500;
    public string System => JobBoards.UsaJobs;
    public string PageFor(string board) => board.Equals("all", StringComparison.OrdinalIgnoreCase)
        ? "https://www.usajobs.gov/Search/Results" : $"https://www.usajobs.gov/Search/Results?a={Uri.EscapeDataString(board)}";

    private Dictionary<string, string> Headers()
    {
        var o = usaJobs.Value;
        if (!o.IsConfigured) throw new JobBoardException("USAJobs needs its free key: register at developer.usajobs.gov and add the key and email to the settings.");
        return new Dictionary<string, string> { ["Authorization-Key"] = o.ApiKey!.Trim(), ["User-Agent"] = o.Email!.Trim() };
    }

    private static string Query(string board, int page) =>
        $"https://data.usajobs.gov/api/search?ResultsPerPage={Page}&Page={page}" + (board.Equals("all", StringComparison.OrdinalIgnoreCase) ? "" : $"&Organization={Uri.EscapeDataString(board)}");

    public async Task<BoardReading> ReadAsync(string board, IReadOnlySet<string> described, ReadingMeter meter, CancellationToken ct)
    {
        var headers = Headers();
        var max = Math.Max(1, options.Value.MaxJobsPerBoard);
        var jobs = new List<BoardJob>();
        var complete = false;
        for (var page = 1; jobs.Count < max; page++)
        {
            using var doc = await http.GetJsonAsync(Query(board, page), meter, ct, headers);
            var (items, pages) = JobBoardReader.UsaJobs(doc.RootElement);
            jobs.AddRange(items);
            if (page >= pages || items.Count == 0) { complete = true; break; }
        }
        return new BoardReading(jobs.Take(max).ToList(), complete && jobs.Count <= max, meter.Requests, meter.Retries);
    }

    public async Task<BoardIdentity> IdentifyAsync(string board, ReadingMeter meter, CancellationToken ct)
    {
        using var doc = await http.GetJsonAsync(Query(board, 1).Replace($"ResultsPerPage={Page}", "ResultsPerPage=1"), meter, ct, Headers());
        var total = doc.RootElement.TryGetProperty("SearchResult", out var r) && r.TryGetProperty("SearchResultCountAll", out var all) && all.TryGetInt32(out var n) ? n : 0;
        return new BoardIdentity(total > 0, total, "U.S. federal government");
    }
}

/// <summary>
/// Hacker News' monthly "Ask HN: Who is hiring?" thread (ADR 0055), through the public Algolia HN Search API. One
/// "board", <c>whoishiring</c>: the newest such thread by the user <c>whoishiring</c>. A reading is two calls
/// (find the thread, fetch it whole). Each top-level comment is one job, set under the employer it names.
/// </summary>
public sealed class HackerNewsSource(BoardHttp http, IOptions<JobInventoryOptions> options) : IJobSource
{
    public const string Board = "whoishiring";
    public const string Name = "Hacker News: Who is hiring?";
    private const string Search = "https://hn.algolia.com/api/v1/search_by_date?tags=story,author_whoishiring&hitsPerPage=10";
    // Replies nest below every comment in the one answer, so this allows far more depth than the usual limit.
    private const int Depth = 512;

    public string System => JobBoards.HackerNews;
    public string PageFor(string board) => FoundId is { } id ? JobBoardReader.HackerNewsItemUrl(id) : "https://news.ycombinator.com/user?id=whoishiring";
    private volatile string? FoundId;

    private static void Require(string board)
    {
        if (!board.Equals(Board, StringComparison.OrdinalIgnoreCase)) throw new JobBoardException("There is no board with that name.") { NotFound = true };
    }

    /// <summary>The newest thread whose title starts "Ask HN: Who is hiring?" among the user's latest stories, and how many comments it has.</summary>
    private async Task<(string Id, int Comments)?> FindThreadAsync(ReadingMeter meter, CancellationToken ct)
    {
        using var doc = await http.GetJsonAsync(Search, meter, ct);
        if (doc.RootElement.ValueKind != JsonValueKind.Object || !doc.RootElement.TryGetProperty("hits", out var hits) || hits.ValueKind != JsonValueKind.Array)
            throw new JobBoardException("The search's answer was not a list of stories.");
        (string Id, long At, int Comments)? best = null;
        foreach (var hit in hits.EnumerateArray())
        {
            if (hit.ValueKind != JsonValueKind.Object) continue;
            var title = JobBoardReader.TextOf(hit, "title");
            var id = JobBoardReader.TextOf(hit, "objectID");
            if (title is null || id is null || id.Length is 0 or > 12 || !id.All(char.IsAsciiDigit)) continue;
            if (!title.TrimStart().StartsWith("Ask HN: Who is hiring?", StringComparison.OrdinalIgnoreCase)) continue;
            var at = hit.TryGetProperty("created_at_i", out var t) && t.ValueKind == JsonValueKind.Number && t.TryGetInt64(out var secs) ? secs : 0;
            var comments = hit.TryGetProperty("num_comments", out var c) && c.ValueKind == JsonValueKind.Number && c.TryGetInt32(out var count) ? count : 0;
            if (best is null || at > best.Value.At) best = (id, at, comments);
        }
        if (best is { } found) FoundId = found.Id;
        return best is { } b ? (b.Id, b.Comments) : null;
    }

    public async Task<BoardReading> ReadAsync(string board, IReadOnlySet<string> described, ReadingMeter meter, CancellationToken ct)
    {
        Require(board);
        var thread = await FindThreadAsync(meter, ct) ?? throw new JobBoardException("No current \"Who is hiring?\" thread was found.");
        using var doc = await http.GetJsonAsync($"https://hn.algolia.com/api/v1/items/{thread.Id}", meter, ct, maxDepth: Depth);
        var all = JobBoardReader.HackerNews(doc.RootElement).ToList();
        var max = Math.Max(1, options.Value.MaxJobsPerBoard);
        return new BoardReading(all.Take(max).ToList(), all.Count <= max, meter.Requests, meter.Retries);
    }

    public async Task<BoardIdentity> IdentifyAsync(string board, ReadingMeter meter, CancellationToken ct)
    {
        Require(board);
        // One search call: the thread's comment count is an upper bound on its jobs, not a count of them.
        return await FindThreadAsync(meter, ct) is { } thread ? new BoardIdentity(true, thread.Comments, Name) : new BoardIdentity(false, 0, null);
    }
}
