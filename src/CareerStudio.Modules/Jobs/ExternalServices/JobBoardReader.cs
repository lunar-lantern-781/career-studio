using System.Globalization;
using System.Net;
using System.Text.Json;
using System.Text.RegularExpressions;
using CareerStudio.Modules.Inbox.BusinessObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Jobs.ExternalServices;

/// <summary>One job as a board lists it, cleaned: plain text only, and an application address that is a web address.</summary>
public sealed record BoardJob(
    string Id, string? Requisition, string Title, string? Location, string? Country, bool Remote, string? Department, string? EmploymentType,
    string? Salary, string Description, string ApplyUrl, string? SourceUrl, DateTime? PostedAt);

public sealed class JobBoardException(string message, Exception? inner = null) : Exception(message, inner);

public interface IJobBoardReader
{
    /// <summary>Every job the board lists now. Throws <see cref="JobBoardException"/> when the board cannot be read.</summary>
    Task<IReadOnlyList<BoardJob>> FetchAsync(string ats, string boardId, CancellationToken ct);
}

public sealed class JobInventoryOptions
{
    /// <summary>Whether Find jobs shows the jobs read from employers' boards. Reading them does not depend on this.</summary>
    public bool Enabled { get; set; }
    /// <summary>How many of these jobs one search shows, at most.</summary>
    public int SearchResults { get; set; } = 100;
    /// <summary>The most jobs taken from one board in one reading.</summary>
    public int MaxJobsPerBoard { get; set; } = 3000;
    /// <summary>The largest answer accepted from a board, in megabytes.</summary>
    public int MaxResponseMegabytes { get; set; } = 64;
    /// <summary>A pause between one board and the next, so that no service is asked in a burst.</summary>
    public int PauseMilliseconds { get; set; } = 400;
    /// <summary>The country searched. A job known to be elsewhere is left out; one whose country is not known is kept.</summary>
    public string Country { get; set; } = "US";
}

/// <summary>
/// Reads the job boards that three hiring systems publish for anyone to read (ADR 0048). The addresses are
/// fixed here and only the board's name varies, which is checked to be a plain name, so nothing typed into the
/// registry can send a request anywhere else. No key is used and nothing is sent but the request for the list.
/// </summary>
public sealed partial class JobBoardReader(HttpClient http, IOptions<JobInventoryOptions> options) : IJobBoardReader
{
    public const int MaxDescription = 20_000;
    private const int LeverPage = 500;
    private readonly JobInventoryOptions _options = options.Value;

    [GeneratedRegex("^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$")]
    private static partial Regex BoardName();

    public static bool IsBoardName(string? value) => value is not null && BoardName().IsMatch(value);

    /// <summary>The page a person would open to see the board.</summary>
    public static string PageFor(string ats, string boardId) => ats switch
    {
        JobBoards.Greenhouse => $"https://boards.greenhouse.io/{boardId}",
        JobBoards.Lever => $"https://jobs.lever.co/{boardId}",
        _ => $"https://jobs.ashbyhq.com/{boardId}",
    };

    public async Task<IReadOnlyList<BoardJob>> FetchAsync(string ats, string boardId, CancellationToken ct)
    {
        if (!IsBoardName(boardId)) throw new JobBoardException("That is not a board name.");
        var max = Math.Max(1, _options.MaxJobsPerBoard);
        switch (ats)
        {
            case JobBoards.Greenhouse:
                using (var doc = await GetAsync($"https://boards-api.greenhouse.io/v1/boards/{boardId}/jobs?content=true", ct))
                    return Greenhouse(doc.RootElement).Take(max).ToList();
            case JobBoards.Ashby:
                using (var doc = await GetAsync($"https://api.ashbyhq.com/posting-api/job-board/{boardId}?includeCompensation=true", ct))
                    return Ashby(doc.RootElement).Take(max).ToList();
            case JobBoards.Lever:
                // This one answers in pages: ask until a page comes back short.
                var all = new List<BoardJob>();
                for (var skip = 0; all.Count < max && skip < max; skip += LeverPage)
                {
                    using var doc = await GetAsync($"https://api.lever.co/v0/postings/{boardId}?mode=json&limit={LeverPage}&skip={skip}", ct);
                    if (doc.RootElement.ValueKind != JsonValueKind.Array) throw new JobBoardException("The board's answer was not a list of jobs.");
                    all.AddRange(Lever(doc.RootElement));
                    if (doc.RootElement.GetArrayLength() < LeverPage) break;
                }
                return all.Take(max).ToList();
            default:
                throw new JobBoardException("That hiring system is not one Career Studio reads.");
        }
    }

    private async Task<JsonDocument> GetAsync(string address, CancellationToken ct)
    {
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, address);
            request.Headers.Accept.ParseAdd("application/json");
            request.Headers.UserAgent.ParseAdd("CareerStudio-job-reader/1.0");
            using var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, ct);
            if (response.StatusCode == HttpStatusCode.NotFound) throw new JobBoardException("There is no board with that name.");
            if (!response.IsSuccessStatusCode) throw new JobBoardException($"The board answered {(int)response.StatusCode}.");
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
            return await JsonDocument.ParseAsync(kept, new JsonDocumentOptions { MaxDepth = 32 }, ct);
        }
        catch (JobBoardException) { throw; }
        catch (JsonException e) { throw new JobBoardException("The board's answer could not be read.", e); }
        catch (HttpRequestException e) { throw new JobBoardException("The board could not be reached.", e); }
        catch (TaskCanceledException e) when (!ct.IsCancellationRequested) { throw new JobBoardException("The board took too long to answer.", e); }
    }

    public static IEnumerable<BoardJob> Greenhouse(JsonElement root)
    {
        if (root.ValueKind != JsonValueKind.Object || !root.TryGetProperty("jobs", out var jobs) || jobs.ValueKind != JsonValueKind.Array)
            throw new JobBoardException("The board's answer was not a list of jobs.");
        foreach (var item in jobs.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object) continue;
            var id = item.TryGetProperty("id", out var n) && n.ValueKind == JsonValueKind.Number ? n.GetRawText() : null;
            var address = WebAddress(Text(item, "absolute_url"));
            var location = item.TryGetProperty("location", out var place) && place.ValueKind == JsonValueKind.Object ? Text(place, "name") : null;
            // Its descriptions arrive as markup written out in entities: turned back into markup, then into text.
            var description = PlainOfHtml(WebUtility.HtmlDecode(Text(item, "content") ?? ""));
            if (Make(id, Text(item, "requisition_id"), Text(item, "title"), location, null, Says(location, "remote"),
                    FirstName(item, "departments"), null, null, description, address, address, Date(Text(item, "first_published") ?? Text(item, "updated_at"))) is { } job)
                yield return job;
        }
    }

    public static IEnumerable<BoardJob> Lever(JsonElement root)
    {
        foreach (var item in root.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object) continue;
            var categories = item.TryGetProperty("categories", out var c) && c.ValueKind == JsonValueKind.Object ? c : default;
            var parts = new List<string?> { Text(item, "descriptionPlain") };
            if (item.TryGetProperty("lists", out var lists) && lists.ValueKind == JsonValueKind.Array)
                foreach (var list in lists.EnumerateArray().Take(12))
                    if (list.ValueKind == JsonValueKind.Object)
                    {
                        parts.Add(Text(list, "text"));
                        parts.Add(PlainOfHtml((Text(list, "content") ?? "").Replace("</li>", "</li>\n", StringComparison.OrdinalIgnoreCase)));
                    }
            parts.Add(Text(item, "additionalPlain"));
            var posted = item.TryGetProperty("createdAt", out var ms) && ms.ValueKind == JsonValueKind.Number && ms.TryGetInt64(out var value) && value is > 0 and < 99_999_999_999_999
                ? DateTimeOffset.FromUnixTimeMilliseconds(value).UtcDateTime : (DateTime?)null;
            var location = categories.ValueKind == JsonValueKind.Object ? Text(categories, "location") : null;
            if (Make(Text(item, "id"), null, Text(item, "text"), location, Text(item, "country"),
                    string.Equals(Text(item, "workplaceType"), "remote", StringComparison.OrdinalIgnoreCase) || Says(location, "remote"),
                    categories.ValueKind == JsonValueKind.Object ? Text(categories, "team") : null,
                    categories.ValueKind == JsonValueKind.Object ? Text(categories, "commitment") : null, null,
                    string.Join("\n\n", parts.Where(p => !string.IsNullOrWhiteSpace(p))),
                    WebAddress(Text(item, "applyUrl")) ?? WebAddress(Text(item, "hostedUrl")), WebAddress(Text(item, "hostedUrl")), posted) is { } job)
                yield return job;
        }
    }

    public static IEnumerable<BoardJob> Ashby(JsonElement root)
    {
        if (root.ValueKind != JsonValueKind.Object || !root.TryGetProperty("jobs", out var jobs) || jobs.ValueKind != JsonValueKind.Array)
            throw new JobBoardException("The board's answer was not a list of jobs.");
        foreach (var item in jobs.EnumerateArray())
        {
            if (item.ValueKind != JsonValueKind.Object) continue;
            if (item.TryGetProperty("isListed", out var listed) && listed.ValueKind == JsonValueKind.False) continue;
            var country = item.TryGetProperty("address", out var a) && a.ValueKind == JsonValueKind.Object && a.TryGetProperty("postalAddress", out var postal) && postal.ValueKind == JsonValueKind.Object
                ? Text(postal, "addressCountry") : null;
            var mode = Text(item, "workplaceType");
            var remote = mode is not null ? string.Equals(mode, "remote", StringComparison.OrdinalIgnoreCase) : item.TryGetProperty("isRemote", out var r) && r.ValueKind == JsonValueKind.True;
            var pay = item.TryGetProperty("compensation", out var comp) && comp.ValueKind == JsonValueKind.Object
                ? Text(comp, "scrapeableCompensationSalarySummary") ?? Text(comp, "compensationTierSummary") : null;
            var description = Text(item, "descriptionPlain") ?? PlainOfHtml(Text(item, "descriptionHtml") ?? "");
            if (Make(Text(item, "id"), null, Text(item, "title"), Text(item, "location"), country, remote, Text(item, "department") ?? Text(item, "team"),
                    Spaced(Text(item, "employmentType")), pay, description, WebAddress(Text(item, "applyUrl")) ?? WebAddress(Text(item, "jobUrl")), WebAddress(Text(item, "jobUrl")),
                    Date(Text(item, "publishedAt"))) is { } job)
                yield return job;
        }
    }

    /// <summary>A job needs an id, a title and somewhere to apply; one without is left out rather than shown half made.</summary>
    private static BoardJob? Make(string? id, string? requisition, string? title, string? location, string? country, bool remote, string? department,
        string? type, string? salary, string description, string? apply, string? source, DateTime? posted)
    {
        var name = Line(title, 200);
        if (string.IsNullOrWhiteSpace(id) || id.Length > 80 || name.Length == 0 || apply is null) return null;
        var text = TextSanitizer.MultiLine(description).Trim();
        var place = Null(Line(location, 200));
        return new BoardJob(id, Null(Line(requisition, 80)), name, place, CountryCode(country) ?? CountryOfPlace(place), remote, Null(Line(department, 120)),
            Null(Line(type, 60)), Null(Line(salary, 120)), text.Length <= MaxDescription ? text : text[..MaxDescription], apply, source, posted);
    }

    private static string PlainOfHtml(string html) => html.Length == 0 ? "" : WebUtility.HtmlDecode(RequirementRules.TextOfHtml(html));

    private static string? Text(JsonElement item, string name) =>
        item.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    private static string? FirstName(JsonElement item, string name) =>
        item.TryGetProperty(name, out var list) && list.ValueKind == JsonValueKind.Array && list.GetArrayLength() > 0 && list[0].ValueKind == JsonValueKind.Object ? Text(list[0], "name") : null;

    private static bool Says(string? text, string word) => text is not null && text.Contains(word, StringComparison.OrdinalIgnoreCase);

    /// <summary>"FullTime" as "Full time".</summary>
    private static string? Spaced(string? value) => value is null ? null : SplitWords().Replace(value, " $1").Trim() is { Length: > 0 } s ? char.ToUpperInvariant(s[0]) + s[1..].ToLowerInvariant() : null;

    [GeneratedRegex("(?<=[a-z])([A-Z])")]
    private static partial Regex SplitWords();

    private static string? CountryCode(string? value)
    {
        var text = value?.Trim();
        if (string.IsNullOrEmpty(text)) return null;
        if (text.Length == 2 && text.All(char.IsAsciiLetter)) return text.ToUpperInvariant();
        return text.ToLowerInvariant() switch
        {
            "united states" or "united states of america" or "usa" => "US",
            "united kingdom" => "GB", "canada" => "CA", "india" => "IN", "germany" => "DE", "france" => "FR", "ireland" => "IE",
            "australia" => "AU", "singapore" => "SG", "japan" => "JP", "netherlands" => "NL", "spain" => "ES", "brazil" => "BR", "mexico" => "MX",
            // A country this short list does not know is still a country that is not the one searched.
            _ => "ZZ",
        };
    }

    private static readonly (string Code, string[] Says)[] Places =
    [
        ("GB", ["united kingdom", "london", "england", "scotland", "manchester", "edinburgh", "uk"]), ("IE", ["ireland", "dublin", "cork"]),
        ("IN", ["india", "bengaluru", "bangalore", "hyderabad", "mumbai", "pune", "gurgaon", "gurugram", "chennai", "delhi", "noida"]),
        ("CA", ["canada", "toronto", "vancouver", "montreal", "ottawa", "ontario", "british columbia"]), ("DE", ["germany", "berlin", "munich", "hamburg", "frankfurt"]),
        ("FR", ["france", "paris"]), ("NL", ["netherlands", "amsterdam"]), ("ES", ["spain", "madrid", "barcelona"]), ("PT", ["portugal", "lisbon"]),
        ("PL", ["poland", "warsaw", "krakow"]), ("SE", ["sweden", "stockholm"]), ("CH", ["switzerland", "zurich"]), ("IT", ["italy", "milan"]),
        ("IL", ["israel", "tel aviv"]), ("SG", ["singapore"]), ("JP", ["japan", "tokyo"]), ("KR", ["korea", "seoul"]), ("CN", ["china", "shanghai", "beijing", "shenzhen"]),
        ("AU", ["australia", "sydney", "melbourne"]), ("NZ", ["new zealand", "auckland"]), ("BR", ["brazil", "sao paulo", "são paulo"]), ("MX", ["mexico", "mexico city"]),
        ("AE", ["united arab emirates", "dubai"]), ("ZZ", ["emea", "apac", "latam", "europe"]),
    ];

    private static readonly HashSet<string> States = new(StringComparer.Ordinal)
    {
        "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV",
        "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY", "DC",
    };

    /// <summary>
    /// The country a place is in, when the board gave none, guessed from what the place says: the United States
    /// by its name or a state's two letters after a comma, another country by its name or a large city of it.
    /// A guess: a place that says neither is left unknown, and a job of unknown country is kept in a search.
    /// </summary>
    public static string? CountryOfPlace(string? place)
    {
        if (string.IsNullOrWhiteSpace(place)) return null;
        var lower = place.ToLowerInvariant();
        if (lower.Contains("united states") || BusinessObjects.KeywordMatch.ContainsPhrase(place, "USA") || BusinessObjects.KeywordMatch.ContainsPhrase(place, "U.S.")) return "US";
        // "Austin, TX" and "Remote, US": two capital letters standing alone after a comma, hyphen or bullet.
        foreach (var part in place.Split([',', '-', '•', '|', ';', '/', '(', ')'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
            if (part == "US" || States.Contains(part)) return "US";
        foreach (var (code, says) in Places)
            if (says.Any(word => BusinessObjects.KeywordMatch.ContainsPhrase(lower, word))) return code;
        return null;
    }

    private static DateTime? Date(string? text) =>
        DateTime.TryParse(text, CultureInfo.InvariantCulture, DateTimeStyles.AdjustToUniversal | DateTimeStyles.AssumeUniversal, out var when) && when.Year is > 2000 and < 2100 ? when : null;

    private static string? Null(string value) => value.Length == 0 ? null : value;

    /// <summary>One line of plain text: no control characters, no markup brackets, spaces collapsed.</summary>
    private static string Line(string? value, int max)
    {
        if (string.IsNullOrWhiteSpace(value)) return "";
        var clean = new string(value.Select(c => char.IsControl(c) || c is '<' or '>' ? ' ' : c).ToArray());
        clean = string.Join(' ', clean.Split(' ', StringSplitOptions.RemoveEmptyEntries));
        return clean.Length <= max ? clean : clean[..max];
    }

    private static string? WebAddress(string? value) =>
        Uri.TryCreate(value?.Trim(), UriKind.Absolute, out var uri) && uri.Scheme is "https" or "http" && uri.AbsoluteUri.Length <= 2000 ? uri.AbsoluteUri : null;
}
