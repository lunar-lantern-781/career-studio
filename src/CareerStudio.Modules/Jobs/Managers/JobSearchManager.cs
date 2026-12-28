using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Jobs.ExternalServices;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Jobs.Managers;

/// <summary>
/// Searching job listings (ADR 0029). The listings come from a paid service with a monthly allowance, so an
/// identical search within a few hours is answered from what was kept, each account has a daily number of new
/// searches, and all accounts together a monthly one. Only accounts may search: a free try may not.
/// </summary>
public sealed class JobSearchManager(
    CareerStudioDbContext db, ICurrentUser currentUser, IJobSearchProvider provider, IOptions<JobSearchOptions> options,
    RuleBasedResumeExtractor reader, RelatedSkills related, AccountManager accounts, JobInventoryManager inventory, TimeProvider clock, ILogger<JobSearchManager> logger)
{
    public const int MaxKeywords = 120;
    public const int MaxSkills = 120;
    public const int MaxLocation = 100;
    public const int MaxPage = 5;
    /// <summary>How many leading skills (the top strengths first) go into the opening search beside the role.</summary>
    public const int SkillsInOpeningSearch = 3;

    private sealed record Skill(string Name, bool Top);
    public static readonly IReadOnlyList<string> PostedChoices = ["all", "today", "3days", "week", "month"];
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    private readonly JobSearchOptions _options = options.Value;
    private DateTime Now => clock.GetUtcNow().UtcDateTime;
    private string Day => Now.ToString("yyyy-MM-dd");
    private string Month => Now.ToString("yyyy-MM");

    /// <summary>What the search page starts with: the role and place in the person's profile.</summary>
    public async Task<JobSearchDefaultsDto> DefaultsAsync(CancellationToken ct)
    {
        RequireAccount();
        var profile = await db.Profiles.AsNoTracking().Where(p => p.UserId == currentUser.UserId)
            .Select(p => new { p.TargetRole, p.CurrentTitle, p.LocationPreference }).FirstOrDefaultAsync(ct);
        var role = profile?.TargetRole is { Length: > 0 } target ? target : profile?.CurrentTitle;
        var skills = await SkillsAsync(ct);
        // A role alone ("Senior Software Engineer") fits jobs in any technology. The search is made the person's
        // own by their leading skills, the top strengths first: one name for each, none the role already says.
        // They go in a field of their own, so the job title stays what the person wrote.
        var leading = new List<string>();
        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var skill in skills)
        {
            if (leading.Count == SkillsInOpeningSearch) break;
            if (!seen.Add(related.Canonical(skill.Name)) || (role is not null && KeywordMatch.ContainsPhrase(role, skill.Name))) continue;
            leading.Add(skill.Name);
        }
        // The location answer is free text for recruiters ("Chicago, IL; open to remote"): its first part is the place.
        var place = profile?.LocationPreference?.Split([';', '(', '|'], 2)[0].Trim();
        return new JobSearchDefaultsDto(provider.IsConfigured || inventory.Shown, Clean(role, MaxKeywords), Clean(string.Join(", ", leading), MaxSkills), Clean(place, MaxLocation), await LeftTodayAsync(ct), skills.Count, _options.DailySearchesPerAccount)
        {
            JobType = await TypeAsync(null, ct) ?? JobTypes.All,
        };
    }

    /// <summary>How many of the newest listings the start page is given.</summary>
    public const int LatestCount = 5;
    /// <summary>How old kept listings may be and still be shown on the start page as today's.</summary>
    public const int LatestHours = 24;

    /// <summary>
    /// What a kept search is found by. A kind of job is part of it, so a full-time search never reuses a mixed result; with no kind
    /// the key is what it always was.
    /// </summary>
    internal string Key(string what, string? where, bool remote, string when, int page, string? type = null) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(
        $"{what.ToLowerInvariant()}|{where?.ToLowerInvariant()}|{remote}|{when}|{page}|{_options.Country}|{_options.Pages}" + (type is null ? "" : $"|{type}"))));

    /// <summary>The kind of job to search for: the one asked for, else the profile's; null (all) means no filter.</summary>
    private async Task<string?> TypeAsync(string? asked, CancellationToken ct)
    {
        var wanted = asked?.Trim().ToLowerInvariant();
        if (string.IsNullOrEmpty(wanted))
            wanted = await db.Profiles.AsNoTracking().Where(p => p.UserId == currentUser.UserId).Select(p => p.JobType).FirstOrDefaultAsync(ct);
        else if (!JobTypes.Choices.Contains(wanted))
            throw ValidationFailedException.For("type", "Choose all, full time, contract, part time or internship.");
        return wanted is null or JobTypes.All ? null : wanted;
    }

    /// <summary>
    /// The newest listings for the search Find jobs opens with (the profile's role, leading skills and place, the
    /// past day), read from what is kept. It never asks the paid service: the plan's monthly searches are few, and
    /// a search made for everyone who opens the start page would use them up. When nothing is kept the page offers
    /// the search, which is then one of the person's own.
    /// </summary>
    public async Task<JobLatestDto> LatestAsync(CancellationToken ct)
    {
        RequireAccount();
        if (!provider.IsConfigured) return new JobLatestDto(false, false, [], null, 0, 0);
        var defaults = await DefaultsAsync(ct);
        var extra = string.Join(' ', (defaults.SkillWords ?? "").Split([',', ' '], StringSplitOptions.RemoveEmptyEntries));
        var what = ((defaults.Keywords ?? "") + " " + extra).Trim();
        if (what.Length < 2) return new JobLatestDto(true, false, [], null, defaults.SearchesLeftToday, 0);
        var key = Key(what, defaults.Location, false, "today", 1, await TypeAsync(null, ct));
        var kept = await db.Set<JobSearchResult>().AsNoTracking().FirstOrDefaultAsync(r => r.QueryKey == key, ct);
        if (kept is null || kept.FetchedAt <= Now.AddHours(-LatestHours)) return new JobLatestDto(true, true, [], null, defaults.SearchesLeftToday, 0);
        var listings = ReadKept(kept.ResultsJson).Listings;
        var dismissed = await DismissedIdsAsync(ct);
        var newest = Rank(listings.Where(j => !dismissed.Contains(j.Id)).ToList(), await SkillsAsync(ct)).OrderByDescending(j => j.PostedAt ?? DateTime.MinValue).Take(LatestCount).ToList();
        return new JobLatestDto(true, true, newest, Utc(kept.FetchedAt), defaults.SearchesLeftToday, listings.Count);
    }

    /// <param name="type">The kind of job: all, fulltime, contract, parttime or internship. Left out, the profile's preference is used (none: any kind).</param>
    public async Task<JobSearchDto> SearchAsync(string? keywords, string? skillWords, string? location, bool remote, string? posted, int? page, CancellationToken ct, string? type = null)
    {
        RequireAccount();
        var kind = await TypeAsync(type, ct);
        var found = await SearchCoreAsync(keywords, skillWords, location, remote, posted, page, kind, ct);
        // How many of the listings on this page fall under each kind; one without a stated kind is under All only.
        var counts = JobTypes.Choices.ToDictionary(c => c, c => c == JobTypes.All ? found.Items.Count : found.Items.Count(j => JobTypes.Of(j.EmploymentType) == c));
        return found with { Type = kind ?? JobTypes.All, TypeCounts = counts };
    }

    private async Task<JobSearchDto> SearchCoreAsync(string? keywords, string? skillWords, string? location, bool remote, string? posted, int? page, string? kind, CancellationToken ct)
    {
        var title = Clean(keywords, int.MaxValue) ?? "";
        // Skills are typed with commas between them; the service takes plain words.
        var extra = string.Join(' ', (Clean(skillWords, int.MaxValue) ?? "").Split([',', ' '], StringSplitOptions.RemoveEmptyEntries));
        var what = (title + " " + extra).Trim();
        var where = Clean(location, int.MaxValue);
        var when = string.IsNullOrWhiteSpace(posted) ? "all" : posted.Trim().ToLowerInvariant();
        var number = page ?? 1;
        var errors = new Dictionary<string, string[]>();
        if (what.Length < 2) errors["keywords"] = ["Enter a job title or some skills, for example \"data analyst\" or \"SQL\"."];
        if (title.Length > MaxKeywords) errors["keywords"] = [$"Keep this to {MaxKeywords} characters. It is now {title.Length}."];
        if (extra.Length > MaxSkills) errors["skills"] = [$"Keep this to {MaxSkills} characters. It is now {extra.Length}."];
        if (where is { Length: > MaxLocation }) errors["location"] = [$"Keep this to {MaxLocation} characters. It is now {where!.Length}."];
        if (!PostedChoices.Contains(when)) errors["posted"] = ["Choose when the job was posted from the list."];
        if (number is < 1 or > MaxPage) errors["page"] = [$"Choose a page from 1 to {MaxPage}."];
        if (errors.Count > 0) throw new ValidationFailedException(errors);
        var skills = await SkillsAsync(ct);

        // Jobs read from employers' own boards come first and cost nothing to show (ADR 0048). They are on the
        // first page only, and are still shown when the listings service is not set up, has no searches left
        // or does not answer: only when there are none does the person hear about that.
        var (direct, open) = number == 1 ? await inventory.FindAsync(title, where, remote, when, ct, kind, byMeaning: true) : ([], 0);
        if (direct.Count == 0)
        {
            // With employers' boards being read there is a search, whether or not a listings service is set up; and
            // when none of their jobs is in the period asked for, the page is told how many a longer one would show.
            JobSearchDto only;
            try
            {
                only = await FromServiceAsync(what, where, remote, when, number, skills, ct, kind);
            }
            catch (AppException e) when (open > 0 && (e is AiUnavailableException || e.Code is "search_limit_reached" or "email_unconfirmed"))
            {
                only = new JobSearchDto(true, [], true, null, await LeftTodayAsync(ct), number, false, skills.Count);
            }
            return (inventory.Shown && !only.Configured ? only with { Configured = true } : only) with { EmployerJobsOpen = open };
        }
        JobSearchDto found;
        try
        {
            found = await FromServiceAsync(what, where, remote, when, number, skills, ct, kind);
        }
        catch (AppException e) when (e is AiUnavailableException || e.Code is "search_limit_reached" or "email_unconfirmed")
        {
            found = new JobSearchDto(true, [], true, null, await LeftTodayAsync(ct), number, false, skills.Count);
            // Only exact matches let the refusal go unsaid. With only similar roles to show, the person is told, beside them, why there are so few.
            if (!direct.Any(j => !j.ByMeaning)) found = found with { Note = new SearchNote(e.Code, e.Message) };
        }
        // A job the employer lists itself is shown once, from the employer: the same employer and title, written
        // plainly ("Contoso, Inc." is "Contoso"; "Sr." is "Senior"), whatever the listing service calls them.
        static string Same(string title, string? company) => BusinessObjects.JobKeys.Loose(company, title);
        var theirs = direct.Select(j => Same(j.Title, j.Company)).ToHashSet(StringComparer.Ordinal);
        // Exact matches always come first, whatever the person's skills; jobs found by meaning follow as a group of their own, the closest first (as they were given).
        var similar = direct.Where(j => j.ByMeaning).ToList();
        return found with { Configured = true, EmployerJobsOpen = open, Items = [.. Rank(direct.Where(j => !j.ByMeaning).ToList(), skills), .. found.Items.Where(j => !theirs.Contains(Same(j.Title, j.Company))), .. Rank(similar, skills, reorder: false)] };
    }

    private async Task<JobSearchDto> FromServiceAsync(string what, string? where, bool remote, string when, int number, IReadOnlyList<Skill> skills, CancellationToken ct, string? kind = null)
    {
        if (!provider.IsConfigured) return new JobSearchDto(false, [], false, null, 0, number, false, 0);

        string KeyFor(int n) => Key(what, where, remote, when, n, kind);
        var key = KeyFor(number);

        var kept = await db.Set<JobSearchResult>().AsNoTracking().FirstOrDefaultAsync(r => r.QueryKey == key, ct);
        if (kept is not null && kept.FetchedAt > Now.AddMinutes(-_options.CacheMinutes))
            return Kept(kept, await LeftTodayAsync(ct), number, skills);

        // The service pages by cursor: a later page starts where the kept page before it said the next one does.
        string? cursor = null;
        if (number > 1)
        {
            var before = KeyFor(number - 1);
            var earlier = await db.Set<JobSearchResult>().AsNoTracking().FirstOrDefaultAsync(r => r.QueryKey == before, ct);
            cursor = earlier is null ? null : ReadKept(earlier.ResultsJson).Next;
            if (cursor is null) throw new ValidationFailedException(new Dictionary<string, string[]> { ["page"] = ["Search again to see these results from the start."] });
        }
        var query = new JobQuery(what, where, remote, when, cursor) { Type = kind };

        // An address nobody has confirmed costs nothing to make, so it does not get to spend the plan's searches.
        // What was kept from someone's earlier search is still shown (above): that costs nothing.
        if (await accounts.NeedsVerificationAsync(currentUser.UserId, ct))
            throw new AccountException(403, "email_unconfirmed", "Confirm your email address to search for jobs: open the link we emailed you.");

        // A new search costs the plan's requests, so its place is taken before the service is asked: the account's
        // daily number, then everyone's monthly one. Counted afterwards, several searches sent at once would each
        // see the same number and all go through.
        var me = currentUser.UserId.ToString("N");
        if (!await ReserveAsync(me, Day, 1, _options.DailySearchesPerAccount, ct))
            throw new AccountException(429, "search_limit_reached",
                kept is null ? "You have used today's job searches. Searches you already made today still open; new ones start again tomorrow."
                             : "You have used today's job searches. Try this one again tomorrow.");
        // The service bills each page it fetches for a search as a request of its own.
        if (!await ReserveAsync("all", Month, _options.Pages, _options.MonthlySearches, ct))
        {
            await ReleaseAsync(me, Day, 1);
            throw new AccountException(429, "search_limit_reached", "Career Studio has used this month's job searches. They start again next month.");
        }

        JobSearchPage found;
        try
        {
            found = await provider.SearchAsync(query, ct);
        }
        catch (JobSearchException e)
        {
            // The service did not answer: the places are given back.
            await ReleaseAsync(me, Day, 1);
            await ReleaseAsync("all", Month, _options.Pages);
            logger.LogWarning("Job search failed: {Reason}", e.Message);
            // Older results are better than none when the service is down.
            if (kept is not null) return Kept(kept, await LeftTodayAsync(ct), number, skills);
            throw new AiUnavailableException("Job listings could not be fetched just now. Try again in a moment.");
        }

        var row = await db.Set<JobSearchResult>().FirstOrDefaultAsync(r => r.QueryKey == key, ct);
        if (row is null) db.Set<JobSearchResult>().Add(row = new JobSearchResult { QueryKey = key });
        row.ResultsJson = JsonSerializer.Serialize(found, Json);
        row.FetchedAt = Now;
        await IndexListingsAsync(key, found, ct);
        // What was kept and is long out of date goes, so the table stays small.
        var old = Now.AddDays(-2);
        await db.Set<JobSearchResult>().Where(r => r.FetchedAt < old).ExecuteDeleteAsync(ct);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // The same search by two people at once: the other one's results are as good.
        }
        return new JobSearchDto(true, Rank(found.Listings, skills), false, Utc(Now), await LeftTodayAsync(ct), number,
            found.Next is not null && number < MaxPage, skills.Count);
    }

    /// <summary>
    /// A few listings for a visitor without an account (a free try), so they can see the search is real before
    /// they sign up. It is the same search an account would make for that title and place over the past week,
    /// so what one fetches the other is answered from. A visitor has a very small number of new searches, and
    /// all visitors together a small monthly one; nothing is matched to a profile, because they have none.
    /// </summary>
    public async Task<JobSearchPreviewDto> PreviewAsync(string? keywords, string? location, CancellationToken ct)
    {
        var what = Clean(keywords, int.MaxValue) ?? "";
        var where = Clean(location, int.MaxValue);
        var errors = new Dictionary<string, string[]>();
        if (what.Length < 2) errors["keywords"] = ["Enter a job title or some skills, for example \"data analyst\" or \"SQL\"."];
        if (what.Length > MaxKeywords) errors["keywords"] = [$"Keep this to {MaxKeywords} characters. It is now {what.Length}."];
        if (where is { Length: > MaxLocation }) errors["location"] = [$"Keep this to {MaxLocation} characters. It is now {where!.Length}."];
        if (errors.Count > 0) throw new ValidationFailedException(errors);
        if (!provider.IsConfigured) return new JobSearchPreviewDto(false, [], 0, false, 0);

        const string when = "week";
        var key = Key(what, where, false, when, 1);
        var kept = await db.Set<JobSearchResult>().AsNoTracking().FirstOrDefaultAsync(r => r.QueryKey == key, ct);
        if (kept is not null && kept.FetchedAt > Now.AddMinutes(-_options.CacheMinutes)) return await PreviewAsync(ReadKept(kept.ResultsJson), true, ct);

        const string more = "Create an account to search as often as you like, matched to your own skills: it is free.";
        var me = currentUser.UserId.ToString("N");
        if (!await ReserveAsync(me, Day, 1, _options.VisitorDailySearches, ct))
            throw new AccountException(429, "search_limit_reached", $"That is all the job searches a free try has for today. {more}");
        if (!await ReserveAsync("visitors", Month, 1, _options.VisitorMonthlySearches, ct))
        {
            await ReleaseAsync(me, Day, 1);
            throw new AccountException(429, "search_limit_reached", $"The free job searches for this month have been used. {more}");
        }
        if (!await ReserveAsync("all", Month, _options.Pages, _options.MonthlySearches, ct))
        {
            await ReleaseAsync(me, Day, 1);
            await ReleaseAsync("visitors", Month, 1);
            throw new AccountException(429, "search_limit_reached", $"The free job searches for this month have been used. {more}");
        }

        JobSearchPage found;
        try
        {
            found = await provider.SearchAsync(new JobQuery(what, where, false, when, null), ct);
        }
        catch (JobSearchException e)
        {
            await ReleaseAsync(me, Day, 1);
            await ReleaseAsync("visitors", Month, 1);
            await ReleaseAsync("all", Month, _options.Pages);
            logger.LogWarning("Job search preview failed: {Reason}", e.Message);
            if (kept is not null) return await PreviewAsync(ReadKept(kept.ResultsJson), true, ct);
            throw new AiUnavailableException("Job listings could not be fetched just now. Try again in a moment.");
        }
        var row = await db.Set<JobSearchResult>().FirstOrDefaultAsync(r => r.QueryKey == key, ct);
        if (row is null) db.Set<JobSearchResult>().Add(row = new JobSearchResult { QueryKey = key });
        row.ResultsJson = JsonSerializer.Serialize(found, Json);
        row.FetchedAt = Now;
        await IndexListingsAsync(key, found, ct);
        try
        {
            await db.SaveChangesAsync(ct);
        }
        catch (DbUpdateException)
        {
            // The same search by two people at once: the other one's results are as good.
        }
        return await PreviewAsync(found, false, ct);
    }

    /// <summary>
    /// One of the listings a preview showed, in full: its description and the link to the posting. A free try
    /// opens <see cref="JobSearchOptions.VisitorOpens"/> different listings in all; opening one again is free.
    /// It is read from what the preview kept, so it never costs a search.
    /// </summary>
    public async Task<JobPreviewDetailDto> OpenPreviewAsync(string? keywords, string? location, string? id, CancellationToken ct)
    {
        var what = Clean(keywords, MaxKeywords) ?? "";
        var where = Clean(location, MaxLocation);
        var wanted = (id ?? "").Trim();
        if (what.Length < 2 || wanted.Length is 0 or > 300) throw new NotFoundException("That listing");
        var kept = await db.Set<JobSearchResult>().AsNoTracking().FirstOrDefaultAsync(r => r.QueryKey == Key(what, where, false, "week", 1), ct);
        var job = (kept is null ? [] : Shown(ReadKept(kept.ResultsJson))).FirstOrDefault(j => j.Id == wanted) ?? throw new NotFoundException("That listing");

        var limit = Math.Max(0, _options.VisitorOpens);
        var left = limit;
        if (currentUser.IsGuest)
        {
            var me = currentUser.UserId.ToString("N");
            var mark = OpenMark(job.Id);
            var opened = await OpenedAsync(me, ct);
            if (!opened.Contains(mark))
            {
                const string refused = "Create an account to open every job the search finds: it is free.";
                if (opened.Count >= limit) throw new AccountException(429, "open_limit_reached", $"A free try opens {Words(limit)} of these jobs. {refused}");
                var row = new JobSearchUse { Scope = me, Period = mark, Count = 1 };
                db.Set<JobSearchUse>().Add(row);
                try
                {
                    await db.SaveChangesAsync(ct);
                }
                catch (DbUpdateException)
                {
                    // The same listing opened twice at the same moment: it is marked, which is all that was wanted.
                }
                db.Entry(row).State = EntityState.Detached;
                opened = await OpenedAsync(me, ct);
                // Two different listings opened at the same moment could both pass the check above: the later one gives way.
                if (opened.Count > limit)
                {
                    await db.Set<JobSearchUse>().Where(u => u.Scope == me && u.Period == mark).ExecuteDeleteAsync(CancellationToken.None);
                    throw new AccountException(429, "open_limit_reached", $"A free try opens {Words(limit)} of these jobs. {refused}");
                }
            }
            left = Math.Max(0, limit - opened.Count);
        }
        return new JobPreviewDetailDto(job.Id, job.Title, job.Company, job.Location, job.Remote, job.PostedAt is { } at ? Utc(at) : null, job.Source,
            job.ApplyUrl, job.Description, job.EmploymentType, job.Salary, left);
    }

    private static string Words(int n) => n switch { 1 => "one", 2 => "two", 3 => "three", _ => n.ToString(System.Globalization.CultureInfo.InvariantCulture) };

    /// <summary>The listings a visitor is shown: the newest few.</summary>
    private IEnumerable<JobListing> Shown(JobSearchPage page) =>
        page.Listings.OrderByDescending(j => j.PostedAt ?? DateTime.MinValue).Take(Math.Clamp(_options.VisitorResults, 1, 10));

    /// <summary>What marks a listing as opened by a visitor, in the small table of counters: short enough for its period column.</summary>
    private static string OpenMark(string id) => "o:" + Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(id)))[..8];

    private async Task<HashSet<string>> OpenedAsync(string scope, CancellationToken ct) =>
        [.. await db.Set<JobSearchUse>().AsNoTracking().Where(u => u.Scope == scope && u.Period.StartsWith("o:")).Select(u => u.Period).ToListAsync(ct)];

    private async Task<JobSearchPreviewDto> PreviewAsync(JobSearchPage page, bool fromKept, CancellationToken ct)
    {
        var limit = Math.Max(0, _options.VisitorOpens);
        var opened = currentUser.IsGuest ? await OpenedAsync(currentUser.UserId.ToString("N"), ct) : [];
        return new(true,
            Shown(page).Select(j => new JobPreviewDto(j.Id, j.Title, j.Company, j.Location, j.Remote, j.PostedAt is { } at ? Utc(at) : null, j.Source, j.EmploymentType, j.Salary,
                opened.Contains(OpenMark(j.Id)))).ToList(),
            page.Listings.Count, fromKept, currentUser.IsGuest ? Math.Max(0, limit - opened.Count) : limit);
    }

    private void RequireAccount()
    {
        if (currentUser.IsGuest) throw new AccountException(403, "account_required", "Create an account to search jobs: it is free.");
    }

    private async Task<int> LeftTodayAsync(CancellationToken ct)
    {
        var scope = currentUser.UserId.ToString("N");
        var day = Day;
        var used = await db.Set<JobSearchUse>().AsNoTracking().Where(u => u.Scope == scope && u.Period == day).Select(u => u.Count).FirstOrDefaultAsync(ct);
        return Math.Max(0, _options.DailySearchesPerAccount - used);
    }

    /// <summary>Takes places in a period's count if that many are left, in a single statement, so two requests cannot both take the last.</summary>
    private async Task<bool> ReserveAsync(string scope, string period, int amount, int limit, CancellationToken ct)
    {
        for (var attempt = 0; attempt < 2; attempt++)
        {
            if (await db.Set<JobSearchUse>().Where(u => u.Scope == scope && u.Period == period && u.Count + amount <= limit)
                    .ExecuteUpdateAsync(s => s.SetProperty(u => u.Count, u => u.Count + amount), ct) == 1) return true;
            if (amount > limit || await db.Set<JobSearchUse>().AnyAsync(u => u.Scope == scope && u.Period == period, ct)) return false;
            var first = new JobSearchUse { Scope = scope, Period = period, Count = amount };
            db.Set<JobSearchUse>().Add(first);
            try
            {
                await db.SaveChangesAsync(ct);
                db.Entry(first).State = EntityState.Detached;
                return true;
            }
            catch (DbUpdateException)
            {
                // Two first searches of the period at the same moment: the other one made the row. Count on it instead.
                db.Entry(first).State = EntityState.Detached;
            }
        }
        return false;
    }

    private Task ReleaseAsync(string scope, string period, int amount) =>
        db.Set<JobSearchUse>().Where(u => u.Scope == scope && u.Period == period && u.Count >= amount)
            .ExecuteUpdateAsync(s => s.SetProperty(u => u.Count, u => u.Count - amount), CancellationToken.None);

    private static JobSearchPage ReadKept(string json)
    {
        try
        {
            return JsonSerializer.Deserialize<JobSearchPage>(json, Json) ?? new([], null);
        }
        catch (JsonException)
        {
            return new([], null);
        }
    }

    private JobSearchDto Kept(JobSearchResult kept, int left, int number, IReadOnlyList<Skill> skills)
    {
        var page = ReadKept(kept.ResultsJson);
        return new JobSearchDto(true, Rank(page.Listings, skills), true, Utc(kept.FetchedAt), left, number, page.Next is not null && number < MaxPage, skills.Count);
    }

    /// <summary>
    /// The profile's skills, strongest first: the top strengths, then by years, then as the profile lists them.
    /// What is kept from a search is shared; this is each person's own.
    /// </summary>
    private async Task<IReadOnlyList<Skill>> SkillsAsync(CancellationToken ct) =>
        await db.Profiles.AsNoTracking().Where(p => p.UserId == currentUser.UserId).SelectMany(p => p.Skills)
            .OrderByDescending(s => s.IsTopStrength).ThenByDescending(s => s.Years ?? 0).ThenBy(s => s.Position)
            .Select(s => new Skill(s.Name, s.IsTopStrength)).ToListAsync(ct);

    /// <summary>
    /// Each listing with the profile skills it names, the best fit first: a top strength counts twice; listings that fit
    /// as many stay in the order the service gave. A skill counts when the listing names it or another name for it.
    /// </summary>
    private IReadOnlyList<JobListingDto> Rank(IReadOnlyList<JobListing> listings, IReadOnlyList<Skill> skills, bool reorder = true)
    {
        if (skills.Count == 0) return listings.Select(j => ToDto(j, [], 0)).ToList();
        return listings.Select(j =>
        {
            var text = j.Title + "\n" + j.Description;
            var named = reader.FindMentions(text).Select(m => related.Canonical(m.Name)).ToHashSet(StringComparer.Ordinal);
            // Two names for one skill in the profile ("SQL Server", "Microsoft SQL Server") count once.
            var matched = skills.Where(s => named.Contains(related.Canonical(s.Name)) || KeywordMatch.ContainsPhrase(text, s.Name))
                .DistinctBy(s => related.Canonical(s.Name), StringComparer.Ordinal).ToList();
            return ToDto(j, matched.Select(s => s.Name).ToList(), matched.Count(s => s.Top));
        }).OrderByDescending(j => reorder ? j.MatchedSkills.Count + j.MatchedTopStrengths : 0).ToList();
    }

    private static JobListingDto ToDto(JobListing j, IReadOnlyList<string> matched, int top) =>
        new(j.Id, j.Title, j.Company, j.Location, j.Remote, j.PostedAt is { } at ? Utc(at) : null, j.Source, j.ApplyUrl, j.Description, j.EmploymentType, j.Salary, matched, top,
            j.Sources ?? (j.Source is null ? [] : [j.Source]), j.Direct ? [.. JobCategories.For(j), JobCategories.Employer] : JobCategories.For(j), j.Direct) { Contacts = j.Contacts, FoundByMeaning = j.ByMeaning };

    // ---- Listings opened and listings dismissed (flow v2) ----

    /// <summary>How many unkept snapshots a person keeps: past it the least recently opened go.</summary>
    public const int MaxSnapshots = 200;
    public const int MaxSnapshotChars = 30_000;
    private IQueryable<JobListingSnapshot> MySnapshots => db.Set<JobListingSnapshot>().Where(s => s.UserId == currentUser.UserId);

    private static string ListingKey(string? id)
    {
        var text = (id ?? "").Trim();
        if (text.Length is 0 or > 120 || text.Any(c => char.IsControl(c) || c is '"' or '\\'))
            throw ValidationFailedException.For("id", "That is not a listing.");
        return text;
    }

    /// <summary>The listing as the person's profile compares it, from what is found now: kept search results, or an employer's own board.</summary>
    private async Task<JobListing?> FindLiveAsync(string id, CancellationToken ct, bool haveSnapshot = false)
    {
        if (id.StartsWith("cs-", StringComparison.Ordinal) && Guid.TryParseExact(id[3..], "N", out var jobId))
        {
            var job = await db.Set<InventoryJob>().AsNoTracking().FirstOrDefaultAsync(j => j.Id == jobId && j.Active && db.Set<Employer>().Any(e => e.Id == j.EmployerId && e.Enabled), ct);
            if (job is null) return null;
            var from = $"{job.Company} careers";
            return new JobListing(id, job.Title, job.Company, job.Location, job.Remote, job.PostedAt, from, job.ApplyUrl, job.Description, job.EmploymentType, job.Salary, [from], Direct: true);
        }
        // 1. By the index of which kept results hold the listing (an indexed lookup).
        var rows = await db.Set<JobSearchResult>().AsNoTracking()
            .Where(r => db.Set<JobSearchListing>().Any(l => l.QueryKey == r.QueryKey && l.ListingId == id)).OrderByDescending(r => r.FetchedAt).Take(20).ToListAsync(ct);
        var found = rows.Select(r => ReadKept(r.ResultsJson).Listings.FirstOrDefault(j => j.Id == id)).FirstOrDefault(j => j is not null);
        if (found is not null || rows.Count > 0) return found;
        // 2. A listing this person has opened before is never searched for in the whole cache: if it is not in the index it is no longer listed.
        if (haveSnapshot) return null;
        // 3. Results kept before the index existed: the full scan, only for a first open that the index could not answer.
        var old = await db.Set<JobSearchResult>().AsNoTracking().Where(r => r.ResultsJson.Contains("\"" + id + "\"")).OrderByDescending(r => r.FetchedAt).Take(20).ToListAsync(ct);
        return old.Select(r => ReadKept(r.ResultsJson).Listings.FirstOrDefault(j => j.Id == id)).FirstOrDefault(j => j is not null);
    }

    /// <summary>Notes which listings a kept result holds (replacing what was noted for it before), so FindLiveAsync can look one up by id.</summary>
    private async Task IndexListingsAsync(string key, JobSearchPage found, CancellationToken ct)
    {
        await db.Set<JobSearchListing>().Where(l => l.QueryKey == key).ExecuteDeleteAsync(ct);
        foreach (var id in found.Listings.Select(j => j.Id).Where(i => !string.IsNullOrEmpty(i) && i.Length <= 120).Distinct(StringComparer.Ordinal))
            db.Set<JobSearchListing>().Add(new JobSearchListing { QueryKey = key, ListingId = id });
    }

    private static string Capped(JobListing listing)
    {
        var json = JsonSerializer.Serialize(listing, Json);
        if (json.Length <= MaxSnapshotChars) return json;
        var room = Math.Max(0, listing.Description.Length - (json.Length - MaxSnapshotChars) - 200);
        return JsonSerializer.Serialize(listing with { Description = listing.Description[..room] }, Json);
    }

    private async Task<JobListingSnapshot> StoreSnapshotAsync(JobListingSnapshot? snapshot, string id, JobListing live, CancellationToken ct)
    {
        var now = Now;
        if (snapshot is null)
        {
            db.Set<JobListingSnapshot>().Add(snapshot = new JobListingSnapshot { Id = Guid.CreateVersion7(), UserId = currentUser.UserId, ListingId = id, ListingJson = Capped(live), CapturedAt = now, LastOpenedAt = now });
            // Only so many are kept: the ones opened longest ago and neither kept as jobs nor marked "not for me" go (a mark is never evicted).
            var extra = await MySnapshots.CountAsync(ct) + 1 - MaxSnapshots;
            if (extra > 0)
            {
                var old = await MySnapshots.Where(s => s.PositionId == null && s.DismissedAt == null).OrderBy(s => s.LastOpenedAt).Take(extra).ToListAsync(ct);
                db.Set<JobListingSnapshot>().RemoveRange(old);
            }
        }
        else if (snapshot.PositionId is null) snapshot.ListingJson = Capped(live);
        snapshot.LastOpenedAt = now;
        return snapshot;
    }

    /// <summary>
    /// Opens a listing: the stored copy is made on first open (and refreshed while the listing is found and not yet a job), so the
    /// page still opens after the service stops listing it. It creates no job; a job is made when the person acts on it.
    /// </summary>
    public async Task<ListingViewDto> OpenListingAsync(string? id, CancellationToken ct)
    {
        RequireAccount();
        var key = ListingKey(id);
        var snapshot = await MySnapshots.FirstOrDefaultAsync(s => s.ListingId == key, ct);
        var live = await FindLiveAsync(key, ct, haveSnapshot: snapshot is not null);
        if (live is null && snapshot is null) throw new NotFoundException("That listing");
        if (live is not null) snapshot = await StoreSnapshotAsync(snapshot, key, live, ct);
        else snapshot!.LastOpenedAt = Now;
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateException) when (live is not null)
        {
            // Opened twice at the same moment: the other call stored it, which is all that was wanted.
            db.ChangeTracker.Clear();
            snapshot = await MySnapshots.AsNoTracking().FirstAsync(s => s.ListingId == key, ct);
        }
        return await ViewAsync(snapshot!, live, ct);
    }

    private async Task<ListingViewDto> ViewAsync(JobListingSnapshot snapshot, JobListing? live, CancellationToken ct)
    {
        var listing = live ?? JsonSerializer.Deserialize<JobListing>(snapshot.ListingJson, Json) ?? throw new NotFoundException("That listing");
        // A job that has since been deleted no longer holds the listing.
        if (snapshot.PositionId is { } kept && !await db.Positions.AnyAsync(p => p.Id == kept && p.UserId == currentUser.UserId, ct))
        {
            snapshot.PositionId = null;
            await db.SaveChangesAsync(ct);
        }
        var dto = Rank([listing], await SkillsAsync(ct))[0];
        return new ListingViewDto(dto, Utc(snapshot.CapturedAt), live is null, snapshot.PositionId, snapshot.DismissedAt is { } at ? Utc(at) : null);
    }

    /// <summary>"Not for me" on a listing that is not a job: it is hidden from what is new, and can be brought back. A kept job is closed or deleted instead.</summary>
    public async Task<ListingViewDto> DismissListingAsync(string? id, bool dismissed, CancellationToken ct)
    {
        RequireAccount();
        var key = ListingKey(id);
        var snapshot = await MySnapshots.FirstOrDefaultAsync(s => s.ListingId == key, ct);
        if (snapshot is null)
        {
            var live = await FindLiveAsync(key, ct) ?? throw new NotFoundException("That listing");
            snapshot = await StoreSnapshotAsync(null, key, live, ct);
        }
        if (snapshot.PositionId is { } kept && await db.Positions.AnyAsync(p => p.Id == kept && p.UserId == currentUser.UserId, ct))
            throw new StateConflictException("listing_kept", "This job is in your list. Close it or delete it there.");
        snapshot.DismissedAt = dismissed ? Now : null;
        await db.SaveChangesAsync(ct);
        return await ViewAsync(snapshot, null, ct);
    }

    /// <summary>The ids of the listings this person said "not for me" to, so the page can leave them out.</summary>
    public async Task<IReadOnlyList<string>> DismissedAsync(CancellationToken ct)
    {
        RequireAccount();
        return [.. await DismissedIdsAsync(ct)];
    }

    internal async Task<HashSet<string>> DismissedIdsAsync(CancellationToken ct) =>
        (await MySnapshots.AsNoTracking().Where(s => s.DismissedAt != null && s.PositionId == null).Select(s => s.ListingId).ToListAsync(ct)).ToHashSet(StringComparer.Ordinal);

    private static DateTime Utc(DateTime value) => DateTime.SpecifyKind(value, DateTimeKind.Utc);

    private static string? Clean(string? value, int max)
    {
        var text = TextSanitizer.SingleLine(value);
        if (text.Length == 0) return null;
        return text.Length <= max ? text : text[..max];
    }
}
