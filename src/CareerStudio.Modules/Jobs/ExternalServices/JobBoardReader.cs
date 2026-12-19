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
    string? Salary, string Description, string ApplyUrl, string? SourceUrl, DateTime? PostedAt)
{
    /// <summary>The employer as the job names it, when a board lists several (USAJobs: the agency). Otherwise the registry's name is used.</summary>
    public string? Company { get; init; }
    public string? Industry { get; init; }
    public decimal? SalaryMin { get; init; }
    public decimal? SalaryMax { get; init; }
    public string? SalaryCurrency { get; init; }
    public string? SalaryPeriod { get; init; }
    /// <summary><c>remote</c>, <c>hybrid</c> or <c>onsite</c>, when the board says.</summary>
    public string? WorkplaceType { get; init; }
    public DateTime? ExpiresAt { get; init; }
    /// <summary>Who posted the job, as the hiring system names them (SmartRecruiters does), for its contacts (ADR 0051).</summary>
    public string? Creator { get; init; }
}

public sealed class JobBoardException(string message, Exception? inner = null) : Exception(message, inner)
{
    /// <summary>True when the system says there is no board by that name (as opposed to failing to answer).</summary>
    public bool NotFound { get; init; }
}

public interface IJobBoardReader
{
    /// <summary>Every job the board lists now, and whether that is all of them. Throws <see cref="JobBoardException"/> when the board cannot be read.</summary>
    Task<BoardReading> ReadAsync(string ats, string boardId, IReadOnlySet<string> described, CancellationToken ct);
    /// <summary>Whether a name is a board with jobs on the system, and whom it names.</summary>
    Task<BoardIdentity> IdentifyAsync(string ats, string boardId, CancellationToken ct);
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
    /// <summary>Further tries when a service is busy or briefly failing, with a doubling wait from <see cref="RetryBaseMilliseconds"/>.</summary>
    public int Retries { get; set; } = 3;
    public int RetryBaseMilliseconds { get; set; } = 500;
    /// <summary>The least time between two requests to the same service.</summary>
    public int HostGapMilliseconds { get; set; } = 250;
    /// <summary>For systems that give descriptions one job at a time: how many to ask for in one reading of a board.</summary>
    public int DetailsPerReading { get; set; } = 150;
    /// <summary>Whether boards are read on a schedule (each every <see cref="SyncHours"/>), or only when the owner asks.</summary>
    public bool Schedule { get; set; } = true;
    public int SyncHours { get; set; } = 6;
    /// <summary>How often the schedule looks for boards that are due, and how many it reads at a time.</summary>
    public int ScheduleCheckMinutes { get; set; } = 10;
    public int ScheduleBatch { get; set; } = 25;
    /// <summary>After this many failed readings in a row, a board's jobs are marked unverified (never closed).</summary>
    public int UnverifiedAfterFailures { get; set; } = 3;
    /// <summary>How many candidate employers one discovery run checks.</summary>
    public int DiscoveryBatch { get; set; } = 60;
    /// <summary>What the owner allows for job sources in a month, in US dollars: shown against what is spent.</summary>
    public decimal MonthlyBudgetUsd { get; set; } = 10m;
}

/// <summary>
/// Reads employers' job boards through the connector for each hiring system (<see cref="IJobSource"/>, ADR 0050).
/// The addresses are fixed by the connectors and only the board's name varies, which is checked to be a plain
/// name, so nothing typed into the registry can send a request anywhere else. The static methods turn each
/// system's answer into <see cref="BoardJob"/>s: plain text only, and addresses that are web addresses.
/// </summary>
public sealed partial class JobBoardReader(IEnumerable<IJobSource> sources) : IJobBoardReader
{
    public const int MaxDescription = 20_000;
    private readonly Dictionary<string, IJobSource> _sources = sources.ToDictionary(s => s.System, StringComparer.Ordinal);

    [GeneratedRegex("^[A-Za-z0-9][A-Za-z0-9._-]{0,62}$")]
    private static partial Regex BoardName();

    public static bool IsBoardName(string? value) => value is not null && BoardName().IsMatch(value);

    /// <summary>The page a person would open to see the board.</summary>
    public static string PageFor(string ats, string boardId) => ats switch
    {
        JobBoards.Greenhouse => $"https://boards.greenhouse.io/{boardId}",
        JobBoards.Lever => $"https://jobs.lever.co/{boardId}",
        JobBoards.SmartRecruiters => $"https://jobs.smartrecruiters.com/{boardId}",
        JobBoards.HackerNews => "https://news.ycombinator.com/user?id=whoishiring",
        JobBoards.UsaJobs => boardId.Equals("all", StringComparison.OrdinalIgnoreCase) ? "https://www.usajobs.gov/Search/Results" : $"https://www.usajobs.gov/Search/Results?a={boardId}",
        _ => $"https://jobs.ashbyhq.com/{boardId}",
    };

    private IJobSource SourceFor(string ats, string boardId)
    {
        if (!IsBoardName(boardId)) throw new JobBoardException("That is not a board name.");
        return _sources.TryGetValue(ats, out var source) ? source : throw new JobBoardException("That hiring system is not one Career Studio reads.");
    }

    public Task<BoardReading> ReadAsync(string ats, string boardId, IReadOnlySet<string> described, CancellationToken ct) =>
        SourceFor(ats, boardId).ReadAsync(boardId, described, new ReadingMeter(), ct);

    public Task<BoardIdentity> IdentifyAsync(string ats, string boardId, CancellationToken ct) =>
        SourceFor(ats, boardId).IdentifyAsync(boardId, new ReadingMeter(), ct);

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
                yield return job with { WorkplaceType = Says(location, "remote") ? "remote" : Says(location, "hybrid") ? "hybrid" : null };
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
            {
                var pay = item.TryGetProperty("salaryRange", out var range) && range.ValueKind == JsonValueKind.Object ? range : default;
                yield return job with
                {
                    WorkplaceType = Workplace(Text(item, "workplaceType")),
                    SalaryMin = pay.ValueKind == JsonValueKind.Object ? Number(pay, "min") : null,
                    SalaryMax = pay.ValueKind == JsonValueKind.Object ? Number(pay, "max") : null,
                    SalaryCurrency = pay.ValueKind == JsonValueKind.Object ? Currency(Text(pay, "currency")) : null,
                    SalaryPeriod = pay.ValueKind == JsonValueKind.Object ? Period(Text(pay, "interval")) : null,
                };
            }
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
            {
                // The salary part of the pay, as numbers, when the board gives it so.
                JsonElement salary = default;
                if (comp.ValueKind == JsonValueKind.Object && comp.TryGetProperty("summaryComponents", out var parts) && parts.ValueKind == JsonValueKind.Array)
                    salary = parts.EnumerateArray().FirstOrDefault(p => p.ValueKind == JsonValueKind.Object && string.Equals(Text(p, "compensationType"), "Salary", StringComparison.OrdinalIgnoreCase));
                var has = salary.ValueKind == JsonValueKind.Object;
                yield return job with
                {
                    WorkplaceType = Workplace(mode) ?? (remote ? "remote" : null),
                    SalaryMin = has ? Number(salary, "minValue") : null,
                    SalaryMax = has ? Number(salary, "maxValue") : null,
                    SalaryCurrency = has ? Currency(Text(salary, "currencyCode")) : null,
                    SalaryPeriod = has ? Period(Text(salary, "interval")) : null,
                };
            }
        }
    }

    /// <summary>One page of SmartRecruiters postings, and how many the company has in all.</summary>
    public static (IReadOnlyList<JsonElement> Items, int Total) SmartRecruitersPage(JsonElement root)
    {
        if (root.ValueKind != JsonValueKind.Object || !root.TryGetProperty("content", out var content) || content.ValueKind != JsonValueKind.Array)
            throw new JobBoardException("The board's answer was not a list of jobs.");
        var total = root.TryGetProperty("totalFound", out var t) && t.TryGetInt32(out var n) ? n : content.GetArrayLength();
        return (content.EnumerateArray().Where(e => e.ValueKind == JsonValueKind.Object).Select(e => e.Clone()).ToList(), total);
    }

    /// <summary>A SmartRecruiters posting's description (its sections, in order) and its application page.</summary>
    public static (string? Description, string? Apply) SmartRecruitersDetail(JsonElement root)
    {
        if (root.ValueKind != JsonValueKind.Object) return (null, null);
        var parts = new List<string>();
        if (root.TryGetProperty("jobAd", out var ad) && ad.ValueKind == JsonValueKind.Object && ad.TryGetProperty("sections", out var sections) && sections.ValueKind == JsonValueKind.Object)
            foreach (var name in new[] { "jobDescription", "qualifications", "additionalInformation", "companyDescription" })
                if (sections.TryGetProperty(name, out var section) && section.ValueKind == JsonValueKind.Object)
                {
                    var title = Text(section, "title");
                    var text = PlainOfHtml((Text(section, "text") ?? "").Replace("</li>", "</li>\n", StringComparison.OrdinalIgnoreCase).Replace("</p>", "</p>\n", StringComparison.OrdinalIgnoreCase));
                    if (!string.IsNullOrWhiteSpace(text)) parts.Add(string.IsNullOrWhiteSpace(title) ? text : $"{title}\n{text}");
                }
        return (parts.Count > 0 ? string.Join("\n\n", parts) : null, WebAddress(Text(root, "postingUrl")) ?? WebAddress(Text(root, "applyUrl")));
    }

    /// <summary>A SmartRecruiters posting as a job. Without its description yet, the description is empty and the job is kept with it to follow.</summary>
    public static BoardJob? SmartRecruitersJob(JsonElement item, string board, string? description, string? apply)
    {
        var id = Text(item, "id");
        var location = item.TryGetProperty("location", out var l) && l.ValueKind == JsonValueKind.Object ? l : default;
        var hasPlace = location.ValueKind == JsonValueKind.Object;
        var place = hasPlace ? Text(location, "fullLocation") ?? string.Join(", ", new[] { Text(location, "city"), Text(location, "region"), Text(location, "country")?.ToUpperInvariant() }.Where(p => !string.IsNullOrWhiteSpace(p))) : null;
        var remote = hasPlace && location.TryGetProperty("remote", out var r) && r.ValueKind == JsonValueKind.True;
        var hybrid = hasPlace && location.TryGetProperty("hybrid", out var h) && h.ValueKind == JsonValueKind.True;
        var page = apply ?? (id is null ? null : WebAddress($"https://jobs.smartrecruiters.com/{board}/{Uri.EscapeDataString(id)}"));
        var company = item.TryGetProperty("company", out var c) && c.ValueKind == JsonValueKind.Object ? Text(c, "name") : null;
        return Make(id, Text(item, "refNumber"), Text(item, "name"), place, hasPlace ? Text(location, "country") : null, remote, Label(item, "department") ?? Label(item, "function"),
                Label(item, "typeOfEmployment"), null, description ?? "", page, page, Date(Text(item, "releasedDate"))) is { } job
            ? job with
            {
                Industry = Null(Line(Label(item, "industry"), 80)), WorkplaceType = remote ? "remote" : hybrid ? "hybrid" : hasPlace ? "onsite" : null, Company = Null(Line(company, 120)),
                Creator = item.TryGetProperty("creator", out var cr) && cr.ValueKind == JsonValueKind.Object ? Null(Line(Text(cr, "name"), 120)) : null,
            }
            : null;
    }

    /// <summary>One page of USAJobs search results, and how many pages there are.</summary>
    public static (IReadOnlyList<BoardJob> Jobs, int Pages) UsaJobs(JsonElement root)
    {
        if (root.ValueKind != JsonValueKind.Object || !root.TryGetProperty("SearchResult", out var result) || result.ValueKind != JsonValueKind.Object
            || !result.TryGetProperty("SearchResultItems", out var items) || items.ValueKind != JsonValueKind.Array)
            throw new JobBoardException("The answer was not a list of jobs.");
        var pages = result.TryGetProperty("UserArea", out var area) && area.ValueKind == JsonValueKind.Object && area.TryGetProperty("NumberOfPages", out var np)
            ? (np.ValueKind == JsonValueKind.Number && np.TryGetInt32(out var p) ? p : int.TryParse(np.GetString(), out var q) ? q : 1) : 1;
        var jobs = new List<BoardJob>();
        foreach (var item in items.EnumerateArray())
        {
            if (!item.TryGetProperty("MatchedObjectDescriptor", out var d) || d.ValueKind != JsonValueKind.Object) continue;
            var details = d.TryGetProperty("UserArea", out var ua) && ua.ValueKind == JsonValueKind.Object && ua.TryGetProperty("Details", out var det) && det.ValueKind == JsonValueKind.Object ? det : default;
            var hasDetails = details.ValueKind == JsonValueKind.Object;
            var duties = hasDetails && details.TryGetProperty("MajorDuties", out var md) && md.ValueKind == JsonValueKind.Array
                ? string.Join("\n", md.EnumerateArray().Where(x => x.ValueKind == JsonValueKind.String).Select(x => "- " + x.GetString())) : null;
            var text = string.Join("\n\n", new[] { hasDetails ? Text(details, "JobSummary") : null, duties, Text(d, "QualificationSummary") }.Where(x => !string.IsNullOrWhiteSpace(x)));
            var pay = d.TryGetProperty("PositionRemuneration", out var rem) && rem.ValueKind == JsonValueKind.Array && rem.GetArrayLength() > 0 && rem[0].ValueKind == JsonValueKind.Object ? rem[0] : default;
            var hasPay = pay.ValueKind == JsonValueKind.Object;
            decimal? Amount(string name) => hasPay && decimal.TryParse(Text(pay, name), NumberStyles.Number, CultureInfo.InvariantCulture, out var v) && v > 0 ? v : null;
            var remote = hasDetails && details.TryGetProperty("RemoteIndicator", out var ri) && ri.ValueKind == JsonValueKind.True;
            var telework = hasDetails && details.TryGetProperty("TeleworkEligible", out var te) && te.ValueKind == JsonValueKind.True;
            var apply = d.TryGetProperty("ApplyURI", out var au) && au.ValueKind == JsonValueKind.Array && au.GetArrayLength() > 0 && au[0].ValueKind == JsonValueKind.String ? WebAddress(au[0].GetString()) : null;
            var page = WebAddress(Text(d, "PositionURI"));
            var schedule = d.TryGetProperty("PositionSchedule", out var ps) && ps.ValueKind == JsonValueKind.Array && ps.GetArrayLength() > 0 && ps[0].ValueKind == JsonValueKind.Object ? Text(ps[0], "Name") : null;
            var category = d.TryGetProperty("JobCategory", out var jc) && jc.ValueKind == JsonValueKind.Array && jc.GetArrayLength() > 0 && jc[0].ValueKind == JsonValueKind.Object ? Text(jc[0], "Name") : null;
            var low = Amount("MinimumRange");
            var high = Amount("MaximumRange");
            var period = hasPay ? Text(pay, "RateIntervalCode") switch { "PA" => "year", "PH" => "hour", "PM" => "month", "BW" => "week", "PD" => "day", _ => null } : null;
            if (Make(Text(d, "PositionID") ?? Text(d, "MatchedObjectId"), Text(d, "PositionID"), Text(d, "PositionTitle"), Text(d, "PositionLocationDisplay"), "US", remote,
                    Text(d, "DepartmentName"), schedule, low is not null && high is not null && period is not null ? $"${low:N0} to ${high:N0} a {period}" : null,
                    text, apply ?? page, page, Date(Text(d, "PublicationStartDate"))) is { } job)
                jobs.Add(job with
                {
                    Company = Null(Line(Text(d, "OrganizationName"), 120)), Industry = "Government",
                    SalaryMin = low, SalaryMax = high, SalaryCurrency = hasPay ? "USD" : null, SalaryPeriod = period,
                    WorkplaceType = remote ? "remote" : telework ? "hybrid" : "onsite", ExpiresAt = Date(Text(d, "ApplicationCloseDate")),
                });
            _ = category;
        }
        return (jobs, Math.Max(1, pages));
    }

    public static string? TextOf(JsonElement item, string name) => Text(item, name);

    private static string? Label(JsonElement item, string name) =>
        item.TryGetProperty(name, out var value) && value.ValueKind == JsonValueKind.Object ? Text(value, "label") : null;

    private static decimal? Number(JsonElement item, string name) =>
        item.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.Number && v.TryGetDecimal(out var d) && d > 0 && d < 100_000_000 ? d : null;

    private static string? Currency(string? code) => code is { Length: 3 } c && c.All(char.IsAsciiLetter) ? c.ToUpperInvariant() : null;

    /// <summary>"1 YEAR", "per-year-salary", "hourly": the period pay is given for.</summary>
    private static string? Period(string? interval)
    {
        var t = interval?.ToLowerInvariant() ?? "";
        return t.Contains("year") || t.Contains("annual") ? "year" : t.Contains("hour") ? "hour" : t.Contains("month") ? "month" : t.Contains("week") ? "week" : t.Contains("day") ? "day" : null;
    }

    private static string? Workplace(string? value) => value?.Replace("-", "").Replace(" ", "").ToLowerInvariant() switch
    {
        "remote" => "remote", "hybrid" => "hybrid", "onsite" or "inoffice" => "onsite", _ => null,
    };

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
        Uri.TryCreate(value?.Trim(), UriKind.Absolute, out var uri) && uri.Scheme is "https" or "http" && uri.UserInfo.Length == 0 && uri.AbsoluteUri.Length <= 2000 ? uri.AbsoluteUri : null;
}
