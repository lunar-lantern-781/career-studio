using System.Globalization;
using System.Text.Json;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Jobs.ExternalServices;

/// <summary>One job as a listings service gives it, cleaned: plain text only, and a link that is a web address or nothing.</summary>
/// <param name="Sources">Every site the listing was found on (a job is often on several), the main one first. Null in results kept from before this was read.</param>
/// <param name="Direct">True when it was read from the employer's own job board (ADR 0048), not found by a listings service.</param>
public sealed record JobListing(
    string Id, string Title, string? Company, string? Location, bool Remote, DateTime? PostedAt, string? Source,
    string? ApplyUrl, string Description, string? EmploymentType, string? Salary, IReadOnlyList<string>? Sources = null, bool Direct = false)
{
    /// <summary>How many recruiters or hiring contacts the employer named on this job (ADR 0051).</summary>
    public int Contacts { get; init; }
    /// <summary>True when the job was added because it means something like the search, not because its title has the words (ADR 0056).</summary>
    public bool ByMeaning { get; init; }
}

/// <param name="Posted">all, today, 3days, week or month.</param>
/// <param name="Cursor">Where the service said the next results start; nothing for the first ones.</param>
public sealed record JobQuery(string Keywords, string? Location, bool Remote, string Posted, string? Cursor = null)
{
    /// <summary>One of the choices in <c>JobTypes</c> other than all, or null for any kind of job.</summary>
    public string? Type { get; init; }
}

/// <param name="Next">What to send to get the results after these; nothing when there are no more.</param>
public sealed record JobSearchPage(IReadOnlyList<JobListing> Listings, string? Next);

public interface IJobSearchProvider
{
    bool IsConfigured { get; }
    Task<JobSearchPage> SearchAsync(JobQuery query, CancellationToken ct);
}

public sealed class JobSearchOptions
{
    /// <summary>The RapidAPI key for JSearch. A secret: user-secrets or a vault, never a settings file.</summary>
    public string? ApiKey { get; set; }
    public string BaseUrl { get; set; } = "https://jsearch.p.rapidapi.com/";
    public string Host { get; set; } = "jsearch.p.rapidapi.com";
    /// <summary>The search address under <see cref="BaseUrl"/>. The service retired "search" for "search-v2".</summary>
    public string SearchPath { get; set; } = "search-v2";
    public string Country { get; set; } = "us";
    /// <summary>How long one search's results are reused before the service is asked again.</summary>
    public int CacheMinutes { get; set; } = 180;
    /// <summary>
    /// How many of the service's pages (ten listings each) one search fetches, in one request. The service orders
    /// by relevance, not date, so a wider net is what lets the newest be found and put first. Each page costs one
    /// of the plan's requests.
    /// </summary>
    public int PagesPerSearch { get; set; } = 3;
    /// <summary>The setting, kept to what the service takes.</summary>
    public int Pages => Math.Clamp(PagesPerSearch, 1, 5);
    /// <summary>New searches (not answered from what is kept) one account may make in a day.</summary>
    public int DailySearchesPerAccount { get; set; } = 15;
    /// <summary>
    /// For a visitor trying the application without an account (a preview: a few listings, nothing matched to
    /// them). New searches one visitor may make in a day, and all visitors together in a calendar month. Kept
    /// small on purpose: the allowance is paid for, and is there first for the people with accounts.
    /// </summary>
    public int VisitorDailySearches { get; set; } = 2;
    public int VisitorMonthlySearches { get; set; } = 10;
    /// <summary>How many listings a preview shows.</summary>
    public int VisitorResults { get; set; } = 6;
    /// <summary>How many of the listings in previews one visitor may open in full (the description, the link to the posting).</summary>
    public int VisitorOpens { get; set; } = 2;
    /// <summary>New searches all accounts together may make in a calendar month: the plan's allowance, with a margin.</summary>
    public int MonthlySearches { get; set; } = 190;
    /// <summary>What the plan costs a month, in US dollars, as the owner enters it. Unknown until entered.</summary>
    public decimal? MonthlyFeeUsd { get; set; }
    /// <summary>What each request costs beyond the plan, in US dollars, as the owner enters it. Unknown until entered.</summary>
    public decimal? CostPerRequestUsd { get; set; }
}

public sealed class JobSearchException(string message, Exception? inner = null) : Exception(message, inner);

/// <summary>
/// JSearch (through RapidAPI): listings gathered from the public job sites. One request fetches a few pages of ten
/// (<see cref="JobSearchOptions.PagesPerSearch"/>), each billed as a request; the answer carries a cursor for what follows.
/// What comes back is other people's text: it is reduced to plain text here and never treated as markup or
/// instructions. The key and the search itself are not logged.
/// </summary>
public sealed class JSearchProvider(HttpClient http, IOptions<JobSearchOptions> options, ILogger<JSearchProvider> logger) : IJobSearchProvider
{
    public const int MaxDescription = 20_000;
    public const int MaxCursor = 4000;
    private readonly JobSearchOptions _options = options.Value;

    // The hosting script stores "not-configured" in the vault when there is no key yet.
    public bool IsConfigured => !string.IsNullOrWhiteSpace(_options.ApiKey) && _options.ApiKey.Trim() != "not-configured";

    public static string QueryString(JobQuery query, string country, int pages = 1)
    {
        var what = string.IsNullOrWhiteSpace(query.Location) ? query.Keywords : $"{query.Keywords} in {query.Location}";
        var parts = new List<string>
        {
            $"query={Uri.EscapeDataString(what)}", $"num_pages={pages}",
            $"country={Uri.EscapeDataString(country)}", $"date_posted={Uri.EscapeDataString(query.Posted)}",
        };
        if (query.Remote) parts.Add("work_from_home=true");
        if (Profiles.BusinessObjects.JobTypes.ProviderValue(query.Type) is { } employment) parts.Add($"employment_types={employment}");
        if (!string.IsNullOrEmpty(query.Cursor)) parts.Add($"cursor={Uri.EscapeDataString(query.Cursor)}");
        return string.Join('&', parts);
    }

    public async Task<JobSearchPage> SearchAsync(JobQuery query, CancellationToken ct)
    {
        if (!IsConfigured) throw new JobSearchException("No job listings service is configured.");
        using var request = new HttpRequestMessage(HttpMethod.Get, new Uri(new Uri(_options.BaseUrl), _options.SearchPath.Trim('/') + "?" + QueryString(query, _options.Country, _options.Pages)));
        request.Headers.TryAddWithoutValidation("X-RapidAPI-Key", _options.ApiKey!.Trim());
        request.Headers.TryAddWithoutValidation("X-RapidAPI-Host", _options.Host);
        request.Headers.Accept.ParseAdd("application/json");

        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(25));
            using var response = await http.SendAsync(request, timeout.Token);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("The job listings service answered {Status}", (int)response.StatusCode);
                throw new JobSearchException((int)response.StatusCode == 429
                    ? "The job listings service has no searches left for now."
                    : $"The job listings service answered {(int)response.StatusCode}.");
            }
            await using var body = await response.Content.ReadAsStreamAsync(timeout.Token);
            using var document = await JsonDocument.ParseAsync(body, cancellationToken: timeout.Token);
            return Parse(document.RootElement);
        }
        catch (Exception e) when (e is HttpRequestException or JsonException or OperationCanceledException && !ct.IsCancellationRequested)
        {
            logger.LogWarning("The job listings service could not be read: {Reason}", e.GetType().Name);
            throw new JobSearchException("The job listings service could not be reached.", e);
        }
    }

    /// <summary>
    /// Reads the listings out of the service's answer, skipping any that has no title or no description. The
    /// listings are under data.jobs with data.cursor beside them; the older shape, a plain list under data, is read too.
    /// </summary>
    public static JobSearchPage Parse(JsonElement root)
    {
        if (root.ValueKind != JsonValueKind.Object || !root.TryGetProperty("data", out var data)) return new([], null);
        string? next = null;
        if (data.ValueKind == JsonValueKind.Object)
        {
            next = Text(data, "cursor")?.Trim() is { Length: > 0 and <= MaxCursor } cursor ? cursor : null;
            if (!data.TryGetProperty("jobs", out data)) return new([], null);
        }
        if (data.ValueKind != JsonValueKind.Array) return new([], null);
        var jobs = new List<JobListing>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var item in data.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object) continue;
            var title = Line(Text(item, "job_title"), 200);
            var description = Block(Text(item, "job_description"));
            if (title.Length == 0 || description.Length == 0) continue;
            // job_id runs to hundreds of characters; job_uid is the short form of the same thing.
            var id = Line(Text(item, "job_uid"), 200);
            if (id.Length == 0) id = Line(Text(item, "job_id"), 2000) is { Length: > 0 and <= 200 } whole ? whole : "";
            if (id.Length == 0) id = Convert.ToHexString(System.Security.Cryptography.SHA256.HashData(System.Text.Encoding.UTF8.GetBytes(title + "|" + description)))[..32];
            if (!seen.Add(id)) continue;

            var place = string.Join(", ", new[] { Text(item, "job_city"), Text(item, "job_state"), Text(item, "job_country") }
                .Select(p => Line(p, 80)).Where(p => p.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase));
            if (place.Length == 0) place = Line(Text(item, "job_location"), 160);
            jobs.Add(new JobListing(
                id, title, Null(Line(Text(item, "employer_name"), 200)), Null(place), Bool(item, "job_is_remote"), Posted(item),
                Null(Line(Text(item, "job_publisher"), 80)), WebAddress(Text(item, "job_apply_link")), description,
                Null(Line(Text(item, "job_employment_type"), 60)), Salary(item), Sources(item)));
        }
        return new(jobs, jobs.Count > 0 ? next : null);
    }

    public const int MaxSources = 12;

    /// <summary>The site the listing came from and every other site it can be applied to on, each once.</summary>
    private static IReadOnlyList<string> Sources(JsonElement item)
    {
        var names = new List<string?> { Text(item, "job_publisher") };
        if (item.TryGetProperty("apply_options", out var options) && options.ValueKind == JsonValueKind.Array)
            names.AddRange(options.EnumerateArray().Where(o => o.ValueKind == JsonValueKind.Object).Select(o => Text(o, "publisher")));
        return names.Select(n => Line(n, 80)).Where(n => n.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).Take(MaxSources).ToList();
    }

    private static string? Text(JsonElement item, string name) =>
        item.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static bool Bool(JsonElement item, string name) => item.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.True;

    private static double? Number(JsonElement item, string name) =>
        item.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Number && value.TryGetDouble(out var n) ? n : null;

    private static string? Null(string value) => value.Length == 0 ? null : value;

    /// <summary>One line of plain text: no control characters, no markup brackets, spaces collapsed.</summary>
    private static string Line(string? value, int max)
    {
        if (string.IsNullOrWhiteSpace(value)) return "";
        var clean = new string(value.Select(c => char.IsControl(c) || c is '<' or '>' ? ' ' : c).ToArray());
        clean = string.Join(' ', clean.Split(' ', StringSplitOptions.RemoveEmptyEntries));
        return clean.Length <= max ? clean : clean[..max];
    }

    /// <summary>Several lines of plain text: tags dropped, line breaks kept, no control characters, cut to a sensible length.</summary>
    private static string Block(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return "";
        var text = System.Text.RegularExpressions.Regex.Replace(value, "<[^>]{0,200}>", " ");
        text = System.Net.WebUtility.HtmlDecode(text).Replace("\r\n", "\n").Replace('\r', '\n');
        text = new string(text.Select(c => c == '\n' ? c : char.IsControl(c) || c is '<' or '>' ? ' ' : c).ToArray());
        var lines = text.Split('\n').Select(l => string.Join(' ', l.Split(' ', StringSplitOptions.RemoveEmptyEntries)));
        text = System.Text.RegularExpressions.Regex.Replace(string.Join('\n', lines), "\n{3,}", "\n\n").Trim();
        return text.Length <= MaxDescription ? text : text[..MaxDescription];
    }

    /// <summary>Only an ordinary web address may become a link; anything else (javascript:, data:, a bare path) is dropped.</summary>
    private static string? WebAddress(string? value) =>
        Uri.TryCreate(value?.Trim(), UriKind.Absolute, out var uri) && uri.Scheme is "https" or "http" && uri.UserInfo.Length == 0 && uri.AbsoluteUri.Length <= 2000 ? uri.AbsoluteUri : null;

    private static DateTime? Posted(JsonElement item)
    {
        if (Text(item, "job_posted_at_datetime_utc") is { } text
            && DateTime.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out var when)) return when;
        return Number(item, "job_posted_at_timestamp") is { } seconds and > 0 and < 4_000_000_000 ? DateTime.UnixEpoch.AddSeconds(seconds) : null;
    }

    private static string? Salary(JsonElement item)
    {
        var (min, max) = (Number(item, "job_min_salary"), Number(item, "job_max_salary"));
        if (min is null && max is null) return null;
        static string Money(double n) => n.ToString("N0", CultureInfo.InvariantCulture);
        var range = min is { } a && max is { } b && a != b ? $"{Money(a)} to {Money(b)}" : Money((min ?? max)!.Value);
        var period = Line(Text(item, "job_salary_period"), 20).ToLowerInvariant();
        return period.Length > 0 ? $"${range} a {period.TrimEnd('s') switch { "hour" => "hour", "year" => "year", "month" => "month", "week" => "week", "day" => "day", _ => period }}" : $"${range}";
    }
}
