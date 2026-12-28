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
    CareerStudioDbContext db, IJobBoardReader reader, ICurrentUser currentUser, AccountManager accounts, JobIngestionQueue queue, EmployerDiscoveryQueue discovery,
    IOptions<JobInventoryOptions> options, IOptions<JobSearchOptions> searchOptions, JobQueryEmbedder queryEmbedder, IOptions<JobSemanticOptions> semanticOptions,
    TimeProvider clock, ILogger<JobInventoryManager> logger)
{
    private readonly JobInventoryOptions _options = options.Value;
    private readonly JobSemanticOptions _semantic = semanticOptions.Value;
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
        var (running, done, total) = queue.Progress; // before what the run saves is counted, as in DiscoveryStateAsync
        var employers = await db.Set<Employer>().AsNoTracking().OrderBy(e => e.Name).ToListAsync(ct);
        var since = Now.AddHours(-24);
        return new JobInventoryDto(Shown, running, done, total,
            await db.Set<InventoryJob>().CountAsync(j => j.Active, ct), await db.Set<InventoryJob>().CountAsync(j => j.Active && j.FirstSeenAt >= since, ct),
            employers.Count, employers.Count(e => e.Enabled),
            employers.Select(e => new EmployerDto(e.Id, e.Name, e.Ats, e.BoardId, JobBoardReader.PageFor(e.Ats, e.BoardId), e.Enabled, Utc(e.LastRunAt), Utc(e.LastSuccessAt), e.LastError, e.ActiveJobs)
            {
                Industry = e.Industry, Origin = e.Origin, NameConfirmed = e.NameConfirmed, ValidatedAt = Utc(e.ValidatedAt), ConsecutiveFailures = e.ConsecutiveFailures, NextRunAt = Utc(e.NextRunAt),
            }).ToList(),
            JobBoards.All)
        {
            Discovery = await DiscoveryStateAsync(ct), Schedule = _options.Schedule, SyncHours = Math.Clamp(_options.SyncHours, 1, 168),
        };
    }

    private async Task<DiscoveryDto> DiscoveryStateAsync(CancellationToken ct)
    {
        // The run's own state is read BEFORE the counts. Read after them, the last candidate could be saved and the run end
        // in between, and the answer would say "finished" with one still counted as waiting.
        var (running, done, total) = discovery.Progress;
        var counts = await db.Set<EmployerCandidate>().AsNoTracking().GroupBy(c => c.Status).Select(g => new { g.Key, Count = g.Count() }).ToListAsync(ct);
        int Of(string status) => counts.FirstOrDefault(c => c.Key == status)?.Count ?? 0;
        var mismatches = await db.Set<EmployerCandidate>().CountAsync(c => c.Note != null && c.Note.Contains("names another employer"), ct);
        return new DiscoveryDto(running, done, total, counts.Sum(c => c.Count), Of(CandidateStatuses.Pending), Of(CandidateStatuses.Validated), Of(CandidateStatuses.NotFound), Of(CandidateStatuses.Error), mismatches);
    }

    /// <summary>Adds the boards Career Studio proposes to start with. Each is added switched off: reading starts when the owner says.</summary>
    public async Task<JobInventoryDto> SeedAsync(CancellationToken ct)
    {
        await RequireOwnerAsync(ct);
        var have = (await db.Set<Employer>().AsNoTracking().Select(e => new { e.Ats, e.BoardId }).ToListAsync(ct)).Select(e => $"{e.Ats}|{e.BoardId}").ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var (name, ats, board) in JobBoardSeeds.All)
            if (have.Add($"{ats}|{board}"))
                db.Set<Employer>().Add(new Employer { Id = Guid.CreateVersion7(), Name = name, Ats = ats, BoardId = board, Enabled = false, CreatedAt = Now, Origin = EmployerOrigins.Seed, Industry = "Technology" });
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
    public async Task<JobInventoryDto> EnableAsync(Guid? id, bool enabled, CancellationToken ct, bool confirmedOnly = false)
    {
        await RequireOwnerAsync(ct);
        // "Only confirmed" leaves out the boards whose system did not say whose they are (found by discovery on Lever or Ashby).
        var changed = await db.Set<Employer>().Where(e => (id == null || e.Id == id) && (!confirmedOnly || e.NameConfirmed || e.Origin != EmployerOrigins.Discovery))
            .ExecuteUpdateAsync(s => s.SetProperty(e => e.Enabled, enabled), ct);
        if (id is not null && changed == 0) throw new NotFoundException("That employer");
        return await GetAsync(ct);
    }

    /// <summary>
    /// Asks for the next candidates from the directory to be checked (ADR 0050). Answers at once; the checking goes
    /// on behind, a candidate at a time, and only asks each system whether a board by that name exists, has jobs,
    /// and names the employer. A board found is added switched off: reading it is the owner's say.
    /// </summary>
    public async Task<JobInventoryDto> DiscoverAsync(CancellationToken ct)
    {
        await RequireOwnerAsync(ct);
        await EnsureCandidatesAsync(ct);
        var ids = await db.Set<EmployerCandidate>().AsNoTracking().Where(c => c.Status == CandidateStatuses.Pending || c.Status == CandidateStatuses.Error)
            .OrderBy(c => c.Status == CandidateStatuses.Error).ThenBy(c => c.CheckedAt).ThenBy(c => c.Name).Select(c => c.Id).Take(Math.Clamp(_options.DiscoveryBatch, 1, 500)).ToListAsync(ct);
        if (ids.Count == 0) throw new StateConflictException("nothing_to_discover", "Every employer in the directory has been checked.");
        if (!discovery.TryStart(ids)) throw new StateConflictException("already_discovering", "Employers are being checked now. Wait for that to finish.");
        return await GetAsync(ct);
    }

    /// <summary>Puts every directory employer not yet a candidate into the list, waiting to be checked.</summary>
    public async Task EnsureCandidatesAsync(CancellationToken ct)
    {
        var have = (await db.Set<EmployerCandidate>().AsNoTracking().Select(c => c.Name).ToListAsync(ct)).ToHashSet(StringComparer.OrdinalIgnoreCase);
        foreach (var e in BusinessObjects.EmployerDirectory.All.Where(e => !have.Contains(e.Name)))
            db.Set<EmployerCandidate>().Add(new EmployerCandidate
            {
                Id = Guid.CreateVersion7(), Name = e.Name, Industry = e.Industry, Origin = BusinessObjects.EmployerDirectory.Origin,
                Slugs = string.Join(' ', e.Slugs.Where(JobBoardReader.IsBoardName).Take(4)), Status = CandidateStatuses.Pending, CreatedAt = Now,
            });
        await db.SaveChangesAsync(ct);
    }

    /// <summary>
    /// Checks one candidate: each board name on each system, until one is a board with jobs that does not name
    /// another employer. Found: the board is added to the registry switched off (or the one already there is
    /// marked found). A system that cannot answer makes the check an error, tried again in a later run.
    /// </summary>
    public async Task CheckCandidateAsync(Guid candidateId, CancellationToken ct)
    {
        var candidate = await db.Set<EmployerCandidate>().FirstOrDefaultAsync(c => c.Id == candidateId, ct);
        if (candidate is null) return;
        string? failure = null;
        var notes = new List<string>();
        (string Ats, string Board, BoardIdentity Identity)? found = null;
        foreach (var slug in candidate.Slugs.Split(' ', StringSplitOptions.RemoveEmptyEntries))
        {
            foreach (var system in JobBoards.Discoverable)
            {
                BoardIdentity identity;
                try { identity = await reader.IdentifyAsync(system, slug, ct); }
                catch (JobBoardException e) when (e.NotFound) { continue; }
                catch (JobBoardException e) { failure = $"{system}: {e.Message}"; continue; }
                if (!identity.Exists) continue;
                if (identity.CompanyName is { } named && !NamesMatch(candidate.Name, named))
                {
                    notes.Add($"The {system} board “{slug}” names another employer: {named}.");
                    continue;
                }
                found = (system, slug, identity);
                break;
            }
            if (found is not null) break;
        }
        var now = Now;
        (candidate.CheckedAt, candidate.Attempts) = (now, candidate.Attempts + 1);
        if (found is { } f)
        {
            var confirmed = f.Identity.CompanyName is not null;
            var employer = await db.Set<Employer>().FirstOrDefaultAsync(e => e.Ats == f.Ats && e.BoardId == f.Board, ct);
            if (employer is null)
                db.Set<Employer>().Add(employer = new Employer
                {
                    Id = Guid.CreateVersion7(), Name = candidate.Name, Ats = f.Ats, BoardId = f.Board, Enabled = false, CreatedAt = now,
                    Origin = EmployerOrigins.Discovery, Industry = candidate.Industry, NameConfirmed = confirmed, ValidatedAt = now,
                });
            else
            {
                (employer.ValidatedAt, employer.NameConfirmed) = (now, employer.NameConfirmed || confirmed);
                employer.Industry ??= candidate.Industry;
            }
            (candidate.Status, candidate.FoundAts, candidate.FoundBoard, candidate.FoundJobs, candidate.NameConfirmed, candidate.EmployerId) =
                (CandidateStatuses.Validated, f.Ats, f.Board, f.Identity.Jobs, confirmed, employer.Id);
            if (!confirmed) notes.Add($"{f.Ats} does not say whose board this is: check the board's page before switching it on.");
        }
        else candidate.Status = failure is null ? CandidateStatuses.NotFound : CandidateStatuses.Error;
        if (failure is not null && found is null) notes.Add(failure);
        candidate.Note = notes.Count == 0 ? null : Trim(string.Join(" ", notes), 400);
        await db.SaveChangesAsync(ct);
        db.ChangeTracker.Clear();
    }

    /// <summary>"Bosch" and "Robert Bosch GmbH", "Stripe" and "Stripe": one names the other once written plainly.</summary>
    /// <remarks>Whole words: every word of one name is a word of the other ("Ro" is not "Rocket Lab"), or the two are the same once run together ("BoschGroup").</remarks>
    public static bool NamesMatch(string ours, string theirs)
    {
        var a = BusinessObjects.JobKeys.Company(ours).Split(' ', StringSplitOptions.RemoveEmptyEntries);
        var b = BusinessObjects.JobKeys.Company(theirs).Split(' ', StringSplitOptions.RemoveEmptyEntries);
        if (a.Length == 0 || b.Length == 0) return false;
        if (string.Concat(a) == string.Concat(b)) return true;
        var (fewer, more) = a.Length <= b.Length ? (a, b) : (b, a);
        return fewer.All(w => more.Contains(w, StringComparer.Ordinal));
    }

    private static string Trim(string text, int max) => text.Length <= max ? text : text[..max];

    /// <summary>
    /// The Acquisition Control Center's numbers (ADR 0050), every one counted from what is kept now: jobs, their
    /// freshness and duplicates, the employers and each system's health, discovery's progress, and what this
    /// month cost. A price the owner has not entered is reported as unknown rather than guessed.
    /// </summary>
    public async Task<AcquisitionMetricsDto> MetricsAsync(CancellationToken ct)
    {
        await RequireOwnerAsync(ct);
        var now = Now;
        var jobs = db.Set<InventoryJob>().AsNoTracking();
        var active = jobs.Where(j => j.Active);
        var country = _options.Country.Trim().ToUpperInvariant();
        var relevant = country.Length == 2 ? active.Where(j => j.Country == null || j.Country == country) : active;
        int activeCount = await active.CountAsync(ct), unique = await active.Select(j => j.CanonicalKey).Distinct().CountAsync(ct);
        var employers = await db.Set<Employer>().AsNoTracking().ToListAsync(ct);
        var day = now.AddDays(-1);
        var runs = await db.Set<IngestionRun>().AsNoTracking().Where(r => r.StartedAt >= day)
            .Join(db.Set<Employer>(), r => r.EmployerId, e => e.Id, (r, e) => new { e.Ats, r.Error, r.Requests, r.Retries, r.Complete }).ToListAsync(ct);
        var bySystem = await active.Join(db.Set<Employer>(), j => j.EmployerId, e => e.Id, (j, e) => new { e.Ats, j.CanonicalKey })
            .GroupBy(x => x.Ats).Select(g => new { g.Key, Count = g.Count(), Unique = g.Select(x => x.CanonicalKey).Distinct().Count() }).ToListAsync(ct);
        var sources = JobBoards.All.Select(system =>
        {
            var mine = employers.Where(e => e.Ats == system).ToList();
            var r = runs.Where(x => x.Ats == system).ToList();
            var counted = bySystem.FirstOrDefault(b => b.Key == system);
            return new SourceHealthDto(system, mine.Count, mine.Count(e => e.Enabled), mine.Count(e => e.Enabled && e.LastError != null), counted?.Count ?? 0, counted?.Unique ?? 0,
                Utc(mine.Max(e => e.LastSuccessAt)), r.Count, r.Count(x => x.Error != null), r.Sum(x => x.Requests), r.Sum(x => x.Retries), r.Count(x => !x.Complete));
        }).ToList();
        var industries = (await active.GroupBy(j => j.Industry ?? "Not known").Select(g => new { g.Key, Count = g.Count() }).OrderByDescending(g => g.Count).Take(20).ToListAsync(ct))
            .Select(g => new CountDto(g.Key, g.Count)).ToList();
        var errors = (await db.Set<IngestionRun>().AsNoTracking().Where(r => r.Error != null).OrderByDescending(r => r.StartedAt).Take(10)
            .Join(db.Set<Employer>(), r => r.EmployerId, e => e.Id, (r, e) => new { e.Name, e.Ats, r.Error, r.StartedAt }).ToListAsync(ct))
            .Select(x => new RecentErrorDto(x.Name, x.Ats, x.Error!, DateTime.SpecifyKind(x.StartedAt, DateTimeKind.Utc))).ToList();

        // This month: the boards' requests (free), and the paid listings service's, at the prices the owner entered.
        var month = now.ToString("yyyy-MM", System.Globalization.CultureInfo.InvariantCulture);
        var monthStart = new DateTime(now.Year, now.Month, 1, 0, 0, 0, DateTimeKind.Utc);
        var boardRequests = await db.Set<IngestionRun>().Where(r => r.StartedAt >= monthStart).SumAsync(r => (int?)r.Requests, ct) ?? 0;
        var paid = await db.Set<JobSearchUse>().AsNoTracking().Where(u => u.Scope == "all" && u.Period == month).Select(u => u.Count).FirstOrDefaultAsync(ct);
        var search = searchOptions.Value;
        var priced = search.MonthlyFeeUsd is not null || search.CostPerRequestUsd is not null || paid == 0;
        decimal? spent = priced ? (search.MonthlyFeeUsd ?? 0m) + (search.CostPerRequestUsd ?? 0m) * paid : null;
        var uniqueRelevant = await relevant.Select(j => j.CanonicalKey).Distinct().CountAsync(ct);
        var cost = new AcquisitionCostDto(month, _options.MonthlyBudgetUsd, boardRequests, paid, search.MonthlySearches, search.MonthlyFeeUsd, search.CostPerRequestUsd,
            spent, spent is { } s2 && uniqueRelevant > 0 ? Math.Round(s2 / uniqueRelevant, 6) : null, priced);

        return new AcquisitionMetricsDto(
            DateTime.SpecifyKind(now, DateTimeKind.Utc), activeCount, await jobs.CountAsync(j => j.Status == JobStatuses.Unverified, ct), await jobs.CountAsync(j => !j.Active, ct), unique,
            activeCount == 0 ? 0 : Math.Round(1 - (double)unique / activeCount, 4), country, await relevant.CountAsync(ct), uniqueRelevant,
            await jobs.CountAsync(j => j.FirstSeenAt >= day, ct), await jobs.CountAsync(j => j.FirstSeenAt >= now.AddDays(-7), ct),
            await jobs.CountAsync(j => j.ClosedAt >= day, ct), await jobs.CountAsync(j => j.ClosedAt >= now.AddDays(-7), ct),
            await active.CountAsync(j => j.PostedAt >= now.AddDays(-7), ct), await active.CountAsync(j => j.PostedAt >= now.AddDays(-30), ct), await active.CountAsync(j => j.PostedAt < now.AddDays(-90), ct),
            await active.CountAsync(j => j.SalaryMin != null || j.SalaryMax != null, ct), await active.CountAsync(j => j.WorkplaceType != null, ct),
            employers.Count, employers.Count(e => e.Enabled), employers.Count(e => e.Enabled && e.LastError != null), employers.Count(e => e.Enabled && e.LastRunAt == null),
            employers.Count(e => !e.NameConfirmed && e.Origin == EmployerOrigins.Discovery), Utc(employers.Max(e => e.LastSuccessAt)),
            employers.Count(e => e.Enabled && (e.NextRunAt == null || e.NextRunAt <= now)), _options.Schedule, Math.Clamp(_options.SyncHours, 1, 168),
            sources, industries, await DiscoveryStateAsync(ct), [100, 500, 1000], cost, errors)
        {
            RecruiterContacts = await db.Set<Network.DataObjects.RecruiterContact>().CountAsync(ct),
            JobsWithContacts = await db.Set<Network.DataObjects.JobContact>().Join(active, l => l.InventoryJobId, j => j.Id, (l, j) => l.InventoryJobId).Distinct().CountAsync(ct),
            OutreachAiMessages = await db.Set<Network.DataObjects.OutreachMessage>().CountAsync(m => m.CreatedAt >= monthStart && m.Method == "ai", ct),
            OutreachUsers = await db.Set<Network.DataObjects.OutreachMessage>().Where(m => m.CreatedAt >= monthStart).Select(m => m.UserId).Distinct().CountAsync(ct),
        };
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
    /// Reads one board and brings what is kept into line with it: new jobs added, changed ones updated, and, only
    /// when the reading was complete and worked, the ones it no longer lists closed. A board that could not be read
    /// changes nothing (not knowing is not closed); after several failures in a row its jobs are marked unverified,
    /// and they are active again as soon as a reading works. Either way the board's next reading is set: in
    /// <see cref="JobInventoryOptions.SyncHours"/>, or sooner and then later and later while it keeps failing.
    /// </summary>
    public async Task ReadBoardAsync(Guid employerId, CancellationToken ct)
    {
        var employer = await db.Set<Employer>().FirstOrDefaultAsync(e => e.Id == employerId, ct);
        if (employer is null || !employer.Enabled) return;
        var run = new IngestionRun { Id = Guid.CreateVersion7(), EmployerId = employer.Id, StartedAt = Now };
        var watch = Stopwatch.StartNew();
        try
        {
            var existing = await db.Set<InventoryJob>().Where(j => j.EmployerId == employer.Id).ToDictionaryAsync(j => j.ProviderJobId, StringComparer.Ordinal, ct);
            var described = existing.Values.Where(j => j.Description.Length > 0).Select(j => j.ProviderJobId).ToHashSet(StringComparer.Ordinal);
            var reading = await reader.ReadAsync(employer.Ats, employer.BoardId, described, ct);
            (run.Requests, run.Retries, run.Complete) = (reading.Requests, reading.Retries, reading.Complete);
            var fetched = reading.Jobs.DistinctBy(j => j.Id, StringComparer.Ordinal).ToList();
            run.Fetched = fetched.Count;
            var now = Now;
            foreach (var found in fetched)
            {
                if (!existing.TryGetValue(found.Id, out var row))
                {
                    db.Set<InventoryJob>().Add(row = new InventoryJob { Id = Guid.CreateVersion7(), EmployerId = employer.Id, ProviderJobId = found.Id, FirstSeenAt = now });
                    run.Added++;
                }
                // A system that gives descriptions one at a time may not have given this one again: what is kept stays.
                var job = found.Description.Length == 0 && row.Description.Length > 0 ? found with { Description = row.Description } : found;
                var company = job.Company ?? employer.Name;
                var hash = Hash(job, company);
                if (row.ContentHash.Length > 0 && (row.ContentHash != hash || row.Status != JobStatuses.Active)) run.Updated++;
                if (row.ContentHash != hash || row.CanonicalKey.Length == 0)
                {
                    (row.Requisition, row.Title, row.Company, row.Location, row.Country, row.Remote) = (job.Requisition, job.Title, company, job.Location, job.Country, job.Remote);
                    (row.Department, row.EmploymentType, row.Salary, row.Description) = (job.Department, job.EmploymentType, job.Salary, job.Description);
                    (row.ApplyUrl, row.SourceUrl, row.PostedAt, row.ContentHash) = (job.ApplyUrl, job.SourceUrl, job.PostedAt, hash);
                    (row.Industry, row.SalaryMin, row.SalaryMax, row.SalaryCurrency, row.SalaryPeriod) = (job.Industry ?? employer.Industry, job.SalaryMin, job.SalaryMax, job.SalaryCurrency, job.SalaryPeriod);
                    (row.WorkplaceType, row.ExpiresAt) = (job.WorkplaceType, job.ExpiresAt);
                    row.CanonicalKey = BusinessObjects.JobKeys.Canonical(company, job.Title, job.Location, job.Remote);
                }
                (row.LastSeenAt, row.Active, row.Status, row.ClosedAt) = (now, true, JobStatuses.Active, null);
            }
            // Closed only when this reading saw the whole board. A board that lists nothing where it listed jobs
            // before is more likely a fault than every job closing at once: those are left, and the next reading settles it.
            await RecordContactsAsync(employer, fetched, existing, now, ct);
            var listed = fetched.Select(j => j.Id).ToHashSet(StringComparer.Ordinal);
            if (!reading.Complete) run.Error = null;
            else if (fetched.Count > 0 || existing.Count == 0)
                foreach (var gone in existing.Values.Where(j => j.Active && !listed.Contains(j.ProviderJobId)))
                {
                    (gone.Active, gone.Status, gone.ClosedAt) = (false, JobStatuses.Closed, now);
                    run.Closed++;
                }
            else run.Error = "The board listed no jobs. The ones kept were left as they were.";
            (employer.LastRunAt, employer.LastSuccessAt, employer.LastError, employer.ConsecutiveFailures) = (now, now, run.Error, 0);
            employer.ActiveJobs = existing.Values.Count(j => j.Active) + run.Added;
            employer.NextRunAt = now.AddHours(Math.Clamp(_options.SyncHours, 1, 168));
            if (employer.ValidatedAt is null && fetched.Count > 0) employer.ValidatedAt = now;
        }
        catch (JobBoardException e)
        {
            // Nothing read is nothing known: what is kept stays, and the registry says what went wrong.
            db.ChangeTracker.Clear();
            employer = await db.Set<Employer>().FirstAsync(x => x.Id == employerId, ct);
            var now = Now;
            (employer.LastRunAt, employer.LastError, run.Error) = (now, e.Message, e.Message);
            employer.ConsecutiveFailures++;
            // Tried again in an hour, then two, four… and at least once a day.
            employer.NextRunAt = now.AddHours(Math.Min(24, Math.Pow(2, Math.Min(employer.ConsecutiveFailures - 1, 5))));
            if (employer.ConsecutiveFailures >= Math.Max(1, _options.UnverifiedAfterFailures))
                await db.Set<InventoryJob>().Where(j => j.EmployerId == employerId && j.Status == JobStatuses.Active)
                    .ExecuteUpdateAsync(u => u.SetProperty(j => j.Status, JobStatuses.Unverified), ct);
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

    /// <summary>
    /// The contacts the board's postings publish (ADR 0051): who posted the job, a named recruiter or hiring
    /// manager, an email address written out. Kept only for jobs in the United States, linked to the job they are
    /// on, and marked as still published each time they are seen again. Nothing is looked up anywhere else.
    /// </summary>
    private async Task RecordContactsAsync(Employer employer, IReadOnlyList<BoardJob> fetched, Dictionary<string, InventoryJob> existing, DateTime now, CancellationToken ct)
    {
        var rows = db.ChangeTracker.Entries<InventoryJob>().Select(e => e.Entity).Where(j => j.EmployerId == employer.Id).ToDictionary(j => j.ProviderJobId, StringComparer.Ordinal);
        var found = new List<(InventoryJob Job, Network.BusinessObjects.PublishedContact Contact)>();
        foreach (var job in fetched)
        {
            if (!rows.TryGetValue(job.Id, out var row) || row.Country is { } c && c != "US") continue;
            foreach (var contact in Network.BusinessObjects.ContactRules.FromPosting(job.Description.Length > 0 ? job.Description : row.Description, job.Creator))
                found.Add((row, contact));
        }
        if (found.Count == 0) return;
        var keys = found.Select(f => Network.BusinessObjects.ContactRules.Key(f.Job.Company, f.Contact.Name, f.Contact.Email)).Distinct().ToList();
        var known = await db.Set<Network.DataObjects.RecruiterContact>().Where(r => keys.Contains(r.Key)).ToDictionaryAsync(r => r.Key, StringComparer.Ordinal, ct);
        var jobIds = found.Select(f => f.Job.Id).Distinct().ToList();
        var links = (await db.Set<Network.DataObjects.JobContact>().Where(l => jobIds.Contains(l.InventoryJobId)).ToListAsync(ct)).ToDictionary(l => (l.InventoryJobId, l.ContactId));
        foreach (var (job, published) in found)
        {
            var key = Network.BusinessObjects.ContactRules.Key(job.Company, published.Name, published.Email);
            if (!known.TryGetValue(key, out var contact))
            {
                db.Set<Network.DataObjects.RecruiterContact>().Add(contact = new Network.DataObjects.RecruiterContact
                {
                    Id = Guid.CreateVersion7(), Key = key, Name = published.Name, Title = published.Title, Company = job.Company, EmployerId = employer.Id, Kind = published.Kind,
                    Email = published.Email, Source = Network.DataObjects.ContactSources.Posting, SourceUrl = job.SourceUrl ?? job.ApplyUrl, FirstSeenAt = now,
                });
                known[key] = contact;
            }
            (contact.LastVerifiedAt, contact.Location, contact.Industry) = (now, contact.Location ?? job.Location, contact.Industry ?? job.Industry ?? employer.Industry);
            contact.Specialization ??= job.Department;
            if (links.TryGetValue((job.Id, contact.Id), out var link)) link.LastSeenAt = now;
            else
            {
                var added = new Network.DataObjects.JobContact { InventoryJobId = job.Id, ContactId = contact.Id, FirstSeenAt = now, LastSeenAt = now };
                db.Set<Network.DataObjects.JobContact>().Add(added);
                links[(job.Id, contact.Id)] = added;
            }
        }
    }

    /// <summary>The boards the schedule should read now: switched on, and due (or never read), the longest-waiting first.</summary>
    public async Task<IReadOnlyList<Guid>> DueAsync(int count, CancellationToken ct)
    {
        var now = Now;
        return await db.Set<Employer>().AsNoTracking().Where(e => e.Enabled && (e.NextRunAt == null || e.NextRunAt <= now))
            .OrderBy(e => e.NextRunAt).ThenBy(e => e.LastRunAt).Select(e => e.Id).Take(Math.Clamp(count, 1, 500)).ToListAsync(ct);
    }

    private static string Hash(BoardJob j, string company) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(string.Join('\u001f',
        j.Requisition, j.Title, company, j.Location, j.Country, j.Remote, j.Department, j.EmploymentType, j.Salary, j.Description, j.ApplyUrl, j.SourceUrl, j.PostedAt?.Ticks,
        j.Industry, j.SalaryMin, j.SalaryMax, j.SalaryCurrency, j.SalaryPeriod, j.WorkplaceType, j.ExpiresAt?.Ticks))));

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
    /// With <paramref name="byMeaning"/>, jobs whose numbers are close to the search's (ADR 0056) are added after those, under
    /// the same filters and marked as found by meaning. Whatever is wrong with that (off, no key, slow, over the month's
    /// allowance) leaves the answer by words alone.
    /// With them comes how many there are whenever they were posted: an employer's job stays open for weeks, so a
    /// search for the past day shows few of them, and the page can say how many more a longer period would.
    /// </summary>
    public async Task<(IReadOnlyList<JobListing> Listings, int Open)> FindAsync(string title, string? place, bool remote, string when, CancellationToken ct, string? kind = null, bool byMeaning = false)
    {
        if (!Shown) return ([], 0);
        var words = TitleWords(title);
        if (words.Count == 0) return ([], 0);
        // Started now so that it runs beside the reading of titles below; it never fails.
        var vector = byMeaning ? queryEmbedder.EmbedAsync(title, ct, currentUser.UserId) : Task.FromResult<float[]?>(null);
        var query = db.Set<InventoryJob>().AsNoTracking().Where(j => j.Active && db.Set<Employer>().Any(e => e.Id == j.EmployerId && e.Enabled));
        var country = _options.Country.Trim().ToUpperInvariant();
        if (country.Length == 2) query = query.Where(j => j.Country == null || j.Country == country);
        if (remote) query = query.Where(j => j.Remote);
        // The kind of job, by what the employer states: one that states none is under All only.
        query = kind switch
        {
            Profiles.BusinessObjects.JobTypes.Internship => query.Where(j => j.EmploymentType != null && j.EmploymentType.Contains("intern")),
            Profiles.BusinessObjects.JobTypes.Contract => query.Where(j => j.EmploymentType != null && (j.EmploymentType.Contains("contract") || j.EmploymentType.Contains("freelance"))),
            Profiles.BusinessObjects.JobTypes.PartTime => query.Where(j => j.EmploymentType != null && j.EmploymentType.Contains("part")),
            Profiles.BusinessObjects.JobTypes.FullTime => query.Where(j => j.EmploymentType != null && !j.EmploymentType.Contains("intern") && !j.EmploymentType.Contains("part") && !j.EmploymentType.Contains("contract")
                && (j.EmploymentType.Contains("full") || j.EmploymentType.Contains("permanent") || j.EmploymentType.Contains("regular"))),
            _ => query,
        };
        // Jobs the person marked "Not for me" are left out of everything, so the counts stay true.
        var dismissed = await DismissedJobsAsync(ct);
        if (dismissed.Count > 0) query = query.Where(j => !dismissed.Contains(j.Id));
        var days = when switch { "today" => 1, "3days" => 3, "week" => 7, "month" => 30, _ => 0 };
        var since = days > 0 ? Now.AddDays(-days) : DateTime.MinValue;
        // The town or state asked for, or anywhere for a job done from home.
        var town = place?.Split(',')[0].Trim();
        if (!string.IsNullOrEmpty(town)) query = query.Where(j => j.Remote || (j.Location != null && j.Location.Contains(town)));

        // Titles are short: the ones with any of the words are fetched by title alone, in one request, weighed here, and only the
        // ones to show are then read in full. Each word counts the newest 5,000 titles that have it, as when each was asked for on its own.
        var titles = await query.Where(AnyTitleContains(words)).OrderByDescending(j => j.PostedAt).Select(j => new { j.Id, j.Title, j.PostedAt }).ToListAsync(ct);
        var scores = new Dictionary<Guid, (int Hits, DateTime Posted)>();
        foreach (var word in words)
            foreach (var hit in titles.Where(t => Culture.CompareInfo.IndexOf(t.Title, word, System.Globalization.CompareOptions.IgnoreCase | System.Globalization.CompareOptions.IgnoreNonSpace) >= 0).Take(5000))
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
        var (meaning, meaningOpen) = await ByMeaningAsync(query, await vector, fitting.Select(f => f.Key).ToHashSet(), chosen.Count, fitting.Count, days > 0 ? since : null, Math.Max(0, Math.Clamp(_options.SearchResults, 1, 200) - chosen.Count), ct);
        if (chosen.Count == 0 && meaning.Count == 0) return ([], fitting.Count + meaningOpen);
        var meant = meaning.ToHashSet();
        chosen = [.. chosen, .. meaning];
        var rows = await db.Set<InventoryJob>().AsNoTracking().Where(j => chosen.Contains(j.Id)).ToListAsync(ct);
        var contacts = await db.Set<Network.DataObjects.JobContact>().AsNoTracking().Where(l => chosen.Contains(l.InventoryJobId))
            .GroupBy(l => l.InventoryJobId).Select(g => new { g.Key, Count = g.Count() }).ToDictionaryAsync(g => g.Key, g => g.Count, ct);
        var order = chosen.Select((id, i) => (id, i)).ToDictionary(x => x.id, x => x.i);
        // The same job listed twice (one employer, one title, one town) is shown once.
        return (rows.OrderBy(j => order[j.Id]).DistinctBy(j => j.CanonicalKey.Length > 0 ? j.CanonicalKey : j.Id.ToString("N")).Select(j =>
        {
            var from = $"{j.Company} careers";
            return new JobListing($"cs-{j.Id:N}", j.Title, j.Company, j.Location, j.Remote, j.PostedAt, from, j.ApplyUrl, j.Description, j.EmploymentType, j.Salary, [from], Direct: true)
            {
                Contacts = contacts.GetValueOrDefault(j.Id),
                ByMeaning = meant.Contains(j.Id),
            };
        }).ToList(), fitting.Count + meaningOpen);
    }

    /// <summary>
    /// The jobs close in meaning to the search that the words did not find, nearest first, under the filters already on
    /// <paramref name="query"/>; and how many such jobs there are whenever they were posted. Exact comparison (ADR 0056).
    /// </summary>
    private async Task<(List<Guid> Shown, int Open)> ByMeaningAsync(IQueryable<InventoryJob> query, float[]? vector, HashSet<Guid> foundByWords, int exact, int foundCount, DateTime? since, int room, CancellationToken ct)
    {
        if (vector is null) return ([], 0);
        try
        {
            var near = new Microsoft.Data.SqlTypes.SqlVector<float>(vector);
            var model = _semantic.Model;
            // The date, the word matches and the jobs marked "Not for me" are all left out in the query itself, before the nearest are
            // cut and before one is kept for each employer and title, so an older copy of a role never takes the place of today's.
            var wordIds = foundByWords.ToList();
            async Task<List<(Guid Id, DateTime? PostedAt, string Title, string Company, double Distance)>> NearestAsync(IQueryable<InventoryJob> source)
            {
                var rows = await (from s in db.Set<JobEmbedding>().Where(e => e.Model == model).Select(BusinessObjects.JobMeaning.Scored(near, near))
                                  join j in source.Where(j => !wordIds.Contains(j.Id)) on s.JobId equals j.Id
                                  where s.Distance <= Math.Max(_semantic.MaxDistance, _semantic.FallbackDistance)
                                  orderby s.Distance
                                  select new { j.Id, j.PostedAt, j.Title, j.Company, s.Distance }).Take(200).AsNoTracking().ToListAsync(ct);
                // One suggestion for each employer and title: the same role in three towns is one.
                var kinds = new HashSet<string>(StringComparer.Ordinal);
                return rows.Where(c => kinds.Add(BusinessObjects.JobKeys.Loose(c.Company, c.Title))).Select(c => (c.Id, c.PostedAt, c.Title, c.Company, c.Distance)).ToList();
            }
            // Whenever posted, for the count of open jobs; and within the period asked for, for the ones shown.
            var added = await NearestAsync(query);
            var dated = since is null ? added : await NearestAsync(query.Where(j => j.PostedAt != null && j.PostedAt >= since));
            // Few, and close: within the limit and within a band of the best, and fewer where the words found plenty.
            var most = Math.Clamp(_semantic.MaxExtraResults, 0, 100);
            // Words found nothing and nothing is within the limit: the closest few within a little farther, rather than an empty page.
            List<T> Pick<T>(List<T> from, Func<T, double> distance, int words, int most, int cap) =>
                BusinessObjects.JobMeaning.ChooseOrClosest(from, distance, _semantic.MaxDistance, _semantic.Band, Math.Min(BusinessObjects.JobMeaning.Allowed(words, most), cap),
                    pageIsEmpty: foundCount == 0 && exact == 0, _semantic.FallbackDistance, _semantic.FallbackCount);
            var open = Pick(added, c => c.Distance, foundCount, most, int.MaxValue).Count;
            // Together with the word results no more are shown than a search ever shows, and the count of open jobs only
            // counts what could be shown, so "Show all 57" is 57 and "the newest 100" is not more than 100.
            var shown = Pick(dated, c => c.Distance, exact, most, room).Select(c => c.Id).ToList();
            return (shown, open);
        }
        catch (Exception e) when (e is Microsoft.Data.SqlClient.SqlException or InvalidOperationException or DbUpdateException)
        {
            // The words have answered; a database that cannot compare meaning does not take the search down.
            logger.LogWarning(e, "Comparing jobs by meaning failed; the search is answered by words alone.");
            return ([], 0);
        }
    }

    private async Task<List<Guid>> DismissedJobsAsync(CancellationToken ct)
    {
        var ids = await db.Set<Jobs.DataObjects.JobListingSnapshot>().AsNoTracking()
            .Where(s => s.UserId == currentUser.UserId && s.DismissedAt != null && s.PositionId == null && s.ListingId.StartsWith("cs-")).Select(s => s.ListingId).ToListAsync(ct);
        return [.. ids.Select(i => Guid.TryParseExact(i.AsSpan(3), "N", out var g) ? g : Guid.Empty).Where(g => g != Guid.Empty)];
    }

    private static readonly System.Globalization.CultureInfo Culture = System.Globalization.CultureInfo.InvariantCulture;

    private sealed record Word(string Value);

    /// <summary>A title that has any of the words, as one condition. Each word is a parameter of the request, never part of its text.</summary>
    private static System.Linq.Expressions.Expression<Func<InventoryJob, bool>> AnyTitleContains(IReadOnlyList<string> words)
    {
        var job = System.Linq.Expressions.Expression.Parameter(typeof(InventoryJob), "j");
        var contains = typeof(string).GetMethod(nameof(string.Contains), [typeof(string)])!;
        System.Linq.Expressions.Expression? body = null;
        foreach (var word in words)
        {
            var value = System.Linq.Expressions.Expression.Property(System.Linq.Expressions.Expression.Constant(new Word(word)), nameof(Word.Value));
            var has = System.Linq.Expressions.Expression.Call(System.Linq.Expressions.Expression.Property(job, nameof(InventoryJob.Title)), contains, value);
            body = body is null ? has : System.Linq.Expressions.Expression.OrElse(body, has);
        }
        return System.Linq.Expressions.Expression.Lambda<Func<InventoryJob, bool>>(body!, job);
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

/// <summary>Candidates waiting to be checked by discovery, and how far it has got. One run at a time.</summary>
public sealed class EmployerDiscoveryQueue
{
    private readonly Channel<IReadOnlyList<Guid>> _work = Channel.CreateBounded<IReadOnlyList<Guid>>(1);
    private int _running, _done, _total;

    public (bool Running, int Done, int Total) Progress => (Volatile.Read(ref _running) == 1, Volatile.Read(ref _done), Volatile.Read(ref _total));

    public bool TryStart(IReadOnlyList<Guid> candidates)
    {
        if (Interlocked.CompareExchange(ref _running, 1, 0) != 0) return false;
        (_done, _total) = (0, candidates.Count);
        if (_work.Writer.TryWrite(candidates)) return true;
        Volatile.Write(ref _running, 0);
        return false;
    }

    internal ChannelReader<IReadOnlyList<Guid>> Work => _work.Reader;
    internal void Step() => Interlocked.Increment(ref _done);
    internal void Finish() => Volatile.Write(ref _running, 0);
}

/// <summary>Checks the candidates asked for, one after another, each in its own unit of work.</summary>
public sealed class EmployerDiscoveryService(EmployerDiscoveryQueue queue, IServiceScopeFactory scopes, ILogger<EmployerDiscoveryService> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stopping)
    {
        await foreach (var candidates in queue.Work.ReadAllAsync(stopping))
        {
            try
            {
                foreach (var id in candidates)
                {
                    try
                    {
                        await using var scope = scopes.CreateAsyncScope();
                        await scope.ServiceProvider.GetRequiredService<JobInventoryManager>().CheckCandidateAsync(id, stopping);
                    }
                    catch (Exception e) when (e is not OperationCanceledException)
                    {
                        logger.LogError(e, "Checking an employer for a job board failed unexpectedly.");
                    }
                    queue.Step();
                }
            }
            catch (OperationCanceledException) { }
            finally { queue.Finish(); }
        }
    }
}

/// <summary>
/// Reads the boards that are due, on a schedule: every few minutes it looks for switched-on boards whose next
/// reading has come (each is read every <see cref="JobInventoryOptions.SyncHours"/>, sooner after a failure) and
/// hands a batch of them to the same queue the owner's "read now" uses. Off when <see cref="JobInventoryOptions.Schedule"/> is.
/// </summary>
public sealed class JobSyncScheduler(JobIngestionQueue queue, IServiceScopeFactory scopes, IOptions<JobInventoryOptions> options, TimeProvider clock, ILogger<JobSyncScheduler> logger) : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stopping)
    {
        var o = options.Value;
        if (!o.Schedule) return;
        // A moment after starting, so the application is up first.
        try { await Task.Delay(TimeSpan.FromSeconds(30), clock, stopping); } catch (OperationCanceledException) { return; }
        using var timer = new PeriodicTimer(TimeSpan.FromMinutes(Math.Clamp(o.ScheduleCheckMinutes, 1, 1440)), clock);
        do
        {
            try
            {
                if (queue.Progress.Running) continue;
                await using var scope = scopes.CreateAsyncScope();
                var due = await scope.ServiceProvider.GetRequiredService<JobInventoryManager>().DueAsync(o.ScheduleBatch, stopping);
                if (due.Count > 0 && queue.TryStart(due)) logger.LogInformation("Reading {Count} job boards on schedule.", due.Count);
            }
            catch (Exception e) when (e is not OperationCanceledException)
            {
                logger.LogError(e, "The job board schedule could not look for boards that are due.");
            }
        } while (await timer.WaitForNextTickAsync(stopping).ConfigureAwait(false));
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
        ("Hacker News: Who is hiring?", JobBoards.HackerNews, "whoishiring"),
    ];
}
