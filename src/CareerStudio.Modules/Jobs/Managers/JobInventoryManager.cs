using System.Diagnostics;
using System.Security.Cryptography;
using System.Text;
using System.Threading.Channels;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Jobs.ExternalServices;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Jobs.Managers;

/// <summary>
/// The jobs read from employers' own boards (ADR 0048): the registry of boards, reading them, and searching
/// what was read. The registry and the reading are the owner's; the search is for every account. Reading a
/// board takes seconds and there are many, so a reading is asked for here and done by
/// <see cref="JobIngestionService"/>, away from the request that asked.
/// </summary>
public sealed class JobInventoryManager(
    CareerStudioDbContext db, IJobBoardReader reader, ICurrentUser currentUser, AccountManager accounts, JobIngestionQueue queue,
    IOptions<JobInventoryOptions> options, TimeProvider clock, ILogger<JobInventoryManager> logger)
{
    private readonly JobInventoryOptions _options = options.Value;
    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    public bool Shown => _options.Enabled;

    /// <summary>Someone who is not the owner is answered as if there were nothing here.</summary>
    private async Task RequireOwnerAsync(CancellationToken ct)
    {
        if (currentUser.IsGuest || !await accounts.IsOwnerAsync(currentUser.UserId, ct)) throw new NotFoundException();
    }

    public async Task<JobInventoryDto> GetAsync(CancellationToken ct)
    {
        await RequireOwnerAsync(ct);
        var employers = await db.Set<Employer>().AsNoTracking().OrderBy(e => e.Name).ToListAsync(ct);
        var since = Now.AddHours(-24);
        var (running, done, total) = queue.Progress;
        return new JobInventoryDto(Shown, running, done, total,
            await db.Set<InventoryJob>().CountAsync(j => j.Active, ct), await db.Set<InventoryJob>().CountAsync(j => j.Active && j.FirstSeenAt >= since, ct),
            employers.Count, employers.Count(e => e.Enabled),
            employers.Select(e => new EmployerDto(e.Id, e.Name, e.Ats, e.BoardId, JobBoardReader.PageFor(e.Ats, e.BoardId), e.Enabled, Utc(e.LastRunAt), Utc(e.LastSuccessAt), e.LastError, e.ActiveJobs)).ToList(),
            JobBoards.All);
    }

    /// <summary>Adds the boards Career Studio proposes to start with. Each is added switched off: reading starts when the owner says.</summary>
    public async Task<JobInventoryDto> SeedAsync(CancellationToken ct)
    {
        await RequireOwnerAsync(ct);
        var have = (await db.Set<Employer>().AsNoTracking().Select(e => new { e.Ats, e.BoardId }).ToListAsync(ct)).Select(e => $"{e.Ats}|{e.BoardId}").ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var (name, ats, board) in JobBoardSeeds.All)
            if (have.Add($"{ats}|{board}"))
                db.Set<Employer>().Add(new Employer { Id = Guid.CreateVersion7(), Name = name, Ats = ats, BoardId = board, Enabled = false, CreatedAt = Now });
        await db.SaveChangesAsync(ct);
        return await GetAsync(ct);
    }

    public async Task<JobInventoryDto> AddAsync(AddEmployerRequest? request, CancellationToken ct)
    {
        await RequireOwnerAsync(ct);
        var name = Resumes.BusinessObjects.TextSanitizer.SingleLine(request?.Name);
        var ats = (request?.Ats ?? "").Trim().ToLowerInvariant();
        var board = (request?.BoardId ?? "").Trim();
        var errors = new Dictionary<string, string[]>();
        if (name.Length is 0 or > 120) errors["name"] = ["Give the employer's name, in 120 characters or fewer."];
        if (!JobBoards.All.Contains(ats)) errors["ats"] = ["Choose the hiring system from the list."];
        if (!JobBoardReader.IsBoardName(board)) errors["boardId"] = ["Give the board's name as it appears in its address: letters, digits, dots and hyphens."];
        if (errors.Count == 0 && await db.Set<Employer>().AnyAsync(e => e.Ats == ats && e.BoardId == board, ct)) errors["boardId"] = ["That board is already in the list."];
        if (errors.Count > 0) throw new ValidationFailedException(errors);
        db.Set<Employer>().Add(new Employer { Id = Guid.CreateVersion7(), Name = name, Ats = ats, BoardId = board, Enabled = false, CreatedAt = Now });
        await db.SaveChangesAsync(ct);
        return await GetAsync(ct);
    }

    /// <summary>Switches one board on or off, or all of them when no id is given. A board switched off keeps its jobs but they stop being shown.</summary>
    public async Task<JobInventoryDto> EnableAsync(Guid? id, bool enabled, CancellationToken ct)
    {
        await RequireOwnerAsync(ct);
        var changed = await db.Set<Employer>().Where(e => id == null || e.Id == id).ExecuteUpdateAsync(s => s.SetProperty(e => e.Enabled, enabled), ct);
        if (id is not null && changed == 0) throw new NotFoundException("Employer");
        return await GetAsync(ct);
    }

    /// <summary>Asks for the boards that are switched on to be read (or one of them). Answers at once; the reading goes on behind.</summary>
    public async Task<JobInventoryDto> RunAsync(Guid? employerId, CancellationToken ct)
    {
        await RequireOwnerAsync(ct);
        var ids = await db.Set<Employer>().AsNoTracking().Where(e => e.Enabled && (employerId == null || e.Id == employerId)).OrderBy(e => e.LastRunAt).Select(e => e.Id).ToListAsync(ct);
        if (ids.Count == 0)
            throw new StateConflictException("nothing_to_read", employerId is null ? "No board is switched on. Switch on the ones to read first." : "Switch this board on before reading it.");
        if (!queue.TryStart(ids)) throw new StateConflictException("already_reading", "The boards are being read now. Wait for that to finish.");
        return await GetAsync(ct);
    }

    /// <summary>
    /// Reads one board and brings what is kept into line with it: new jobs added, changed ones updated, and the
    /// ones it no longer lists closed. A board that could not be read changes nothing: not knowing is not closed.
    /// </summary>
    public async Task ReadBoardAsync(Guid employerId, CancellationToken ct)
    {
        var employer = await db.Set<Employer>().FirstOrDefaultAsync(e => e.Id == employerId, ct);
        if (employer is null || !employer.Enabled) return;
        var run = new IngestionRun { Id = Guid.CreateVersion7(), EmployerId = employer.Id, StartedAt = Now };
        var watch = Stopwatch.StartNew();
        try
        {
            var fetched = (await reader.FetchAsync(employer.Ats, employer.BoardId, ct)).DistinctBy(j => j.Id, StringComparer.Ordinal).ToList();
            run.Fetched = fetched.Count;
            var existing = await db.Set<InventoryJob>().Where(j => j.EmployerId == employer.Id).ToDictionaryAsync(j => j.ProviderJobId, StringComparer.Ordinal, ct);
            var now = Now;
            foreach (var job in fetched)
            {
                var hash = Hash(job);
                if (!existing.TryGetValue(job.Id, out var row))
                {
                    db.Set<InventoryJob>().Add(row = new InventoryJob { Id = Guid.CreateVersion7(), EmployerId = employer.Id, ProviderJobId = job.Id, FirstSeenAt = now });
                    run.Added++;
                }
                else if (row.ContentHash != hash || !row.Active) run.Updated++;
                if (row.ContentHash != hash)
                {
                    (row.Requisition, row.Title, row.Company, row.Location, row.Country, row.Remote) = (job.Requisition, job.Title, employer.Name, job.Location, job.Country, job.Remote);
                    (row.Department, row.EmploymentType, row.Salary, row.Description) = (job.Department, job.EmploymentType, job.Salary, job.Description);
                    (row.ApplyUrl, row.SourceUrl, row.PostedAt, row.ContentHash) = (job.ApplyUrl, job.SourceUrl, job.PostedAt, hash);
                }
                (row.LastSeenAt, row.Active, row.ClosedAt) = (now, true, null);
            }
            // A board that lists nothing where it listed jobs before is more likely a fault than every job closing at
            // once: those are left as they were, and the next reading settles it.
            var listed = fetched.Select(j => j.Id).ToHashSet(StringComparer.Ordinal);
            if (fetched.Count > 0 || existing.Count == 0)
                foreach (var gone in existing.Values.Where(j => j.Active && !listed.Contains(j.ProviderJobId)))
                {
                    (gone.Active, gone.ClosedAt) = (false, now);
                    run.Closed++;
                }
            else run.Error = "The board listed no jobs. The ones kept were left as they were.";
            (employer.LastRunAt, employer.LastSuccessAt, employer.LastError) = (now, now, run.Error);
            employer.ActiveJobs = existing.Values.Count(j => j.Active) + run.Added;
        }
        catch (JobBoardException e)
        {
            // Nothing read is nothing known: what is kept stays, and the registry says what went wrong.
            db.ChangeTracker.Clear();
            employer = await db.Set<Employer>().FirstAsync(x => x.Id == employerId, ct);
            (employer.LastRunAt, employer.LastError, run.Error) = (Now, e.Message, e.Message);
            logger.LogWarning("Reading the {Ats} board {Board} failed: {Reason}", employer.Ats, employer.BoardId, e.Message);
        }
        run.Milliseconds = (int)Math.Min(int.MaxValue, watch.ElapsedMilliseconds);
        db.Set<IngestionRun>().Add(run);
        // Only the latest readings of a board are kept.
        var old = Now.AddDays(-30);
        await db.Set<IngestionRun>().Where(r => r.EmployerId == employerId && r.StartedAt < old).ExecuteDeleteAsync(ct);
        await db.SaveChangesAsync(ct);
        db.ChangeTracker.Clear();
    }

    private static string Hash(BoardJob j) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join('\u001f',
        j.Requisition, j.Title, j.Location, j.Country, j.Remote, j.Department, j.EmploymentType, j.Salary, j.Description, j.ApplyUrl, j.SourceUrl, j.PostedAt?.Ticks))));

    /// <summary>Words that say how senior a job is or are in every title: they do not say what the job is.</summary>
    private static readonly HashSet<string> Weak = new(StringComparer.OrdinalIgnoreCase)
    {
        "senior", "sr", "junior", "jr", "lead", "staff", "principal", "associate", "mid", "level", "entry", "i", "ii", "iii", "iv", "v",
        "and", "or", "of", "the", "a", "an", "for", "in", "at", "to", "with",
    };

    public static IReadOnlyList<string> TitleWords(string title) =>
        title.Split([' ', ',', '/', '(', ')', '-', '|', ':', ';'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries)
            .Select(w => w.Trim('"', '\'').TrimEnd('.')).Where(w => w.Length > 0 && !Weak.Contains(w)).Distinct(StringComparer.OrdinalIgnoreCase).Take(8).ToList();

    /// <summary>
    /// The open jobs from employers' boards that a search for this title should show: those whose own title has
    /// the title's telling words, the ones with most of them first and the newest first among equals. Nothing
    /// is asked of any service: this reads only what was kept.
    /// With them comes how many there are whenever they were posted: an employer's job stays open for weeks, so a
    /// search for the past day shows few of them, and the page can say how many more a longer period would.
    /// </summary>
    public async Task<(IReadOnlyList<JobListing> Listings, int Open)> FindAsync(string title, string? place, bool remote, string when, CancellationToken ct)
    {
        if (!Shown) return ([], 0);
        var words = TitleWords(title);
        if (words.Count == 0) return ([], 0);
        var query = db.Set<InventoryJob>().AsNoTracking().Where(j => j.Active && db.Set<Employer>().Any(e => e.Id == j.EmployerId && e.Enabled));
        var country = _options.Country.Trim().ToUpperInvariant();
        if (country.Length == 2) query = query.Where(j => j.Country == null || j.Country == country);
        if (remote) query = query.Where(j => j.Remote);
        var days = when switch { "today" => 1, "3days" => 3, "week" => 7, "month" => 30, _ => 0 };
        var since = days > 0 ? Now.AddDays(-days) : DateTime.MinValue;
        // The town or state asked for, or anywhere for a job done from home.
        var town = place?.Split(',')[0].Trim();
        if (!string.IsNullOrEmpty(town)) query = query.Where(j => j.Remote || (j.Location != null && j.Location.Contains(town)));

        // Titles are short: the ones with any of the words are fetched by title alone, weighed here, and only the
        // ones to show are then read in full.
        var scores = new Dictionary<Guid, (int Hits, DateTime Posted)>();
        foreach (var word in words)
            foreach (var hit in await query.Where(j => j.Title.Contains(word)).OrderByDescending(j => j.PostedAt).Select(j => new { j.Id, j.Title, j.PostedAt }).Take(5000).ToListAsync(ct))
            {
                // "Java" is not "JavaScript": the word has to stand as a word in the title.
                if (!BusinessObjects.KeywordMatch.ContainsPhrase(hit.Title, word)) continue;
                scores[hit.Id] = (scores.TryGetValue(hit.Id, out var s) ? s.Hits + 1 : 1, hit.PostedAt ?? DateTime.MinValue);
            }
        // One word of two is too loose ("Engineer" alone for "Backend Engineer" brings every engineer): both are
        // asked for. A longer title may be without one of its words.
        var needed = words.Count <= 2 ? words.Count : words.Count - 1;
        var fitting = scores.Where(s => s.Value.Hits >= needed).ToList();
        var chosen = fitting.Where(s => s.Value.Posted >= since).OrderByDescending(s => s.Value.Hits).ThenByDescending(s => s.Value.Posted)
            .Take(Math.Clamp(_options.SearchResults, 1, 200)).Select(s => s.Key).ToList();
        if (chosen.Count == 0) return ([], fitting.Count);
        var rows = await db.Set<InventoryJob>().AsNoTracking().Where(j => chosen.Contains(j.Id)).ToListAsync(ct);
        var order = chosen.Select((id, i) => (id, i)).ToDictionary(x => x.id, x => x.i);
        return (rows.OrderBy(j => order[j.Id]).Select(j =>
        {
            var from = $"{j.Company} careers";
            return new JobListing($"cs-{j.Id:N}", j.Title, j.Company, j.Location, j.Remote, j.PostedAt, from, j.ApplyUrl, j.Description, j.EmploymentType, j.Salary, [from], Direct: true);
        }).ToList(), fitting.Count);
    }

    private static DateTime? Utc(DateTime? value) => value is { } v ? DateTime.SpecifyKind(v, DateTimeKind.Utc) : null;
}

/// <summary>What is waiting to be read, and how far the reading has got. One reading at a time.</summary>
public sealed class JobIngestionQueue
{
    private readonly Channel<IReadOnlyList<Guid>> _work = Channel.CreateBounded<IReadOnlyList<Guid>>(1);
    private int _running, _done, _total;

    public (bool Running, int Done, int Total) Progress => (Volatile.Read(ref _running) == 1, Volatile.Read(ref _done), Volatile.Read(ref _total));

    public bool TryStart(IReadOnlyList<Guid> employers)
    {
        if (Interlocked.CompareExchange(ref _running, 1, 0) != 0) return false;
        (_done, _total) = (0, employers.Count);
        if (_work.Writer.TryWrite(employers)) return true;
        Volatile.Write(ref _running, 0);
        return false;
    }

    internal ChannelReader<IReadOnlyList<Guid>> Work => _work.Reader;
    internal void Step() => Interlocked.Increment(ref _done);
    internal void Finish() => Volatile.Write(ref _running, 0);
}

/// <summary>Reads the boards that were asked for, one after another with a pause between, each in its own unit of work.</summary>
public sealed class JobIngestionService(JobIngestionQueue queue, IServiceScopeFactory scopes, IOptions<JobInventoryOptions> options, ILogger<JobIngestionService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stopping)
    {
        await foreach (var employers in queue.Work.ReadAllAsync(stopping))
        {
            try
            {
                foreach (var id in employers)
                {
                    try
                    {
                        await using var scope = scopes.CreateAsyncScope();
                        await scope.ServiceProvider.GetRequiredService<JobInventoryManager>().ReadBoardAsync(id, stopping);
                    }
                    catch (Exception e) when (e is not OperationCanceledException)
                    {
                        // One board failing in a way nobody foresaw does not stop the others.
                        logger.LogError(e, "Reading a job board failed unexpectedly.");
                    }
                    queue.Step();
                    await Task.Delay(Math.Clamp(options.Value.PauseMilliseconds, 0, 10_000), stopping);
                }
            }
            catch (OperationCanceledException) { }
            finally { queue.Finish(); }
        }
    }
}

/// <summary>
/// The boards proposed to start with: technology employers in the United States whose boards answered when
/// they were checked on 2026-12-11. A proposal only: each is added switched off.
/// </summary>
public static class JobBoardSeeds
{
    public static readonly IReadOnlyList<(string Name, string Ats, string Board)> All =
    [
        ("Stripe", "greenhouse", "stripe"), ("Databricks", "greenhouse", "databricks"), ("Anthropic", "greenhouse", "anthropic"), ("Cloudflare", "greenhouse", "cloudflare"),
        ("MongoDB", "greenhouse", "mongodb"), ("Datadog", "greenhouse", "datadog"), ("DoorDash", "greenhouse", "doordashusa"), ("Elastic", "greenhouse", "elastic"),
        ("Zscaler", "greenhouse", "zscaler"), ("Okta", "greenhouse", "okta"), ("Waymo", "greenhouse", "waymo"), ("Samsara", "greenhouse", "samsara"),
        ("Brex", "greenhouse", "brex"), ("Toast", "greenhouse", "toast"), ("Roblox", "greenhouse", "roblox"), ("Coinbase", "greenhouse", "coinbase"),
        ("GitLab", "greenhouse", "gitlab"), ("Flexport", "greenhouse", "flexport"), ("Affirm", "greenhouse", "affirm"), ("Robinhood", "greenhouse", "robinhood"),
        ("Block", "greenhouse", "block"), ("Reddit", "greenhouse", "reddit"), ("Airbnb", "greenhouse", "airbnb"), ("Oscar Health", "greenhouse", "oscar"),
        ("Scale AI", "greenhouse", "scaleai"), ("Figma", "greenhouse", "figma"), ("Lyft", "greenhouse", "lyft"), ("Intercom", "greenhouse", "intercom"),
        ("Pinterest", "greenhouse", "pinterest"), ("Asana", "greenhouse", "asana"), ("Instacart", "greenhouse", "instacart"), ("Twilio", "greenhouse", "twilio"),
        ("Epic Games", "greenhouse", "epicgames"), ("Dropbox", "greenhouse", "dropbox"), ("Nuro", "greenhouse", "nuro"), ("Gusto", "greenhouse", "gusto"),
        ("Vercel", "greenhouse", "vercel"), ("Chime", "greenhouse", "chime"), ("Upstart", "greenhouse", "upstart"), ("Faire", "greenhouse", "faire"),
        ("Carta", "greenhouse", "carta"), ("Duolingo", "greenhouse", "duolingo"), ("SoFi", "greenhouse", "sofi"), ("PagerDuty", "greenhouse", "pagerduty"),
        ("HubSpot", "greenhouse", "hubspotjobs"), ("Twitch", "greenhouse", "twitch"), ("Peloton", "greenhouse", "peloton"), ("Coursera", "greenhouse", "coursera"),
        ("Mixpanel", "greenhouse", "mixpanel"), ("New Relic", "greenhouse", "newrelic"), ("Checkr", "greenhouse", "checkr"), ("Yext", "greenhouse", "yext"),
        ("Discord", "greenhouse", "discord"), ("Squarespace", "greenhouse", "squarespace"), ("Tripadvisor", "greenhouse", "tripadvisor"), ("Airtable", "greenhouse", "airtable"),
        ("HelloFresh", "greenhouse", "hellofresh"),
        ("Veeva Systems", "lever", "veeva"), ("Palantir", "lever", "palantir"), ("Zoox", "lever", "zoox"), ("Match Group", "lever", "matchgroup"),
        ("Ro", "lever", "ro"), ("Outreach", "lever", "outreach"), ("Wealthfront", "lever", "wealthfront"), ("Anchorage Digital", "lever", "anchorage"),
        ("OpenAI", "ashby", "openai"), ("Harvey", "ashby", "harvey"), ("Ramp", "ashby", "ramp"), ("Notion", "ashby", "notion"),
        ("Perplexity", "ashby", "perplexity"), ("ElevenLabs", "ashby", "elevenlabs"), ("Supabase", "ashby", "supabase"), ("1Password", "ashby", "1password"),
        ("Modal", "ashby", "modal"), ("Vanta", "ashby", "vanta"), ("Docker", "ashby", "docker"), ("Replit", "ashby", "replit"),
        ("Linear", "ashby", "linear"), ("PostHog", "ashby", "posthog"), ("Quora", "ashby", "quora"), ("Zapier", "ashby", "zapier"),
    ];
}
