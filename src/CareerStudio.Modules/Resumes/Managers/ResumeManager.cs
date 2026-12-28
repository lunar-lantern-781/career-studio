using CareerStudio.Modules.Shared.Persistence;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Exports.ExternalServices;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Templates.Managers;
using CareerStudio.Modules.Templates.BusinessObjects;
using CareerStudio.Modules.Resumes.DataObjects;
using CareerStudio.Modules.Exports.DataObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.Modules.Resumes.Managers;

/// <summary>
/// Resume use cases. Every operation is scoped to the current user; a resume that does not
/// exist and one owned by someone else are indistinguishable (404).
/// </summary>
public sealed class ResumeManager(
    ICareerStudioDb db,
    ICurrentUser currentUser,
    TemplateManager templates,
    IArtifactStore artifactStore,
    TimeProvider clock)
{
    public const int MaxNameLength = 200;
    public const int MaxIdempotencyKeyLength = 100;
    /// <summary>The most resumes one account may keep, archived ones included. Far more than anyone tailoring by hand reaches; it is there so one account cannot fill the database.</summary>
    public const int MaxResumes = 300;
    /// <summary>The most earlier versions kept for one resume. Saving as you type makes many; the oldest go first.</summary>
    public const int MaxRevisions = 200;
    public const string DefaultName = "Untitled resume";

    private DateTime UtcNow => clock.GetUtcNow().UtcDateTime;
    private IQueryable<Resume> Owned => db.Resumes.Where(r => r.UserId == currentUser.UserId);

    // ---- Queries ------------------------------------------------------------------------

    public async Task<PagedResult<ResumeSummaryDto>> ListAsync(ListResumesQuery query, CancellationToken ct)
    {
        var page = Math.Max(1, query.Page);
        var pageSize = Math.Clamp(query.PageSize, 1, 100);
        var status = query.Status == "archived" ? ResumeStatus.Archived : ResumeStatus.Draft;

        var q = Owned.AsNoTracking().Where(r => r.Status == status);

        var search = query.Search?.Trim();
        if (!string.IsNullOrEmpty(search))
        {
            if (search.Length > 100) search = search[..100];
            q = q.Where(r => r.Name.Contains(search) || (r.TargetRole != null && r.TargetRole.Contains(search)));
        }

        var total = await q.CountAsync(ct);

        q = query.Sort == "name"
            ? q.OrderBy(r => r.Name).ThenByDescending(r => r.UpdatedAt)
            : q.OrderByDescending(r => r.UpdatedAt).ThenBy(r => r.Name);

        var rows = await q.Skip((page - 1) * pageSize).Take(pageSize)
            .Select(r => new { Resume = r, RevisionNo = r.CurrentRevision!.RevisionNo })
            .ToListAsync(ct);

        var ids = rows.Select(r => r.Resume.Id).ToList();
        var latest = await LatestExportsAsync(ids, ct);

        var items = rows.Select(r => ToSummary(r.Resume, r.RevisionNo, latest.GetValueOrDefault(r.Resume.Id))).ToList();
        return new PagedResult<ResumeSummaryDto>(items, page, pageSize, total);
    }

    public async Task<WithETag<ResumeDto>> GetAsync(Guid id, CancellationToken ct)
    {
        var resume = await Owned.AsNoTracking().Include(r => r.CurrentRevision)
            .FirstOrDefaultAsync(r => r.Id == id, ct) ?? throw new NotFoundException("That resume");
        return new(ToDto(resume, resume.CurrentRevision!), ETag.From(resume.RowVersion));
    }

    /// <summary>One version of a resume the person owns, as it was saved. Versions are never changed.</summary>
    public async Task<RevisionContentDto> GetRevisionAsync(Guid id, Guid revisionId, CancellationToken ct)
    {
        if (!await Owned.AnyAsync(r => r.Id == id, ct)) throw new NotFoundException("That resume");
        var revision = await db.ResumeRevisions.AsNoTracking().FirstOrDefaultAsync(v => v.Id == revisionId && v.ResumeId == id, ct)
            ?? throw new NotFoundException("That version");
        return new RevisionContentDto(revision.Id, revision.RevisionNo, DateTime.SpecifyKind(revision.CreatedAt, DateTimeKind.Utc),
            ContentJson.DeserializeContent(revision.ContentJson), ContentJson.DeserializeDesign(revision.DesignJson));
    }

    public async Task<IReadOnlyList<RevisionDto>> ListRevisionsAsync(Guid id, CancellationToken ct)
    {
        if (!await Owned.AnyAsync(r => r.Id == id, ct)) throw new NotFoundException("That resume");
        return await db.ResumeRevisions.AsNoTracking()
            .Where(v => v.ResumeId == id)
            .OrderByDescending(v => v.RevisionNo)
            .Select(v => new RevisionDto(v.Id, v.RevisionNo, v.CreatedAt, v.CreatedBy))
            .ToListAsync(ct);
    }

    // ---- Commands -----------------------------------------------------------------------

    public async Task<WithETag<ResumeDto>> CreateAsync(CreateResumeRequest request, string? idempotencyKey, CancellationToken ct)
    {
        idempotencyKey = string.IsNullOrWhiteSpace(idempotencyKey) ? null : idempotencyKey.Trim();
        if (idempotencyKey is { Length: > MaxIdempotencyKeyLength })
            throw new BadRequestException("malformed_request", $"Idempotency-Key must be {MaxIdempotencyKeyLength} characters or fewer.");

        if (idempotencyKey is not null && await FindByIdempotencyKeyAsync(idempotencyKey, ct) is { } replay)
            return replay;

        var name = ValidateName(request.Name ?? DefaultName);
        var targetRole = ValidateTargetRole(request.TargetRole);

        var templateKey = string.IsNullOrWhiteSpace(request.TemplateKey)
            ? request.Design?.TemplateId is { Length: > 0 } fromDesign ? fromDesign : TemplateCatalog.DefaultKey
            : request.TemplateKey.Trim();
        var template = await templates.FindLatestAsync(templateKey, ct)
            ?? throw ValidationFailedException.For("templateKey", "That template is no longer available. Choose another from the list.");

        var content = request.Content ?? ContentFactory.Blank();
        var design = request.Design ?? template.Defaults;
        var (contentJson, designJson, _, _) = await PrepareSnapshotAsync(content, design, ct);

        try
        {
            var resume = await InsertResumeAsync(name, targetRole, contentJson, designJson, idempotencyKey, ct);
            return new(ToDto(resume, resume.CurrentRevision!), ETag.From(resume.RowVersion));
        }
        catch (DbUpdateException) when (idempotencyKey is not null)
        {
            // Lost a race with a concurrent request carrying the same key (e.g. a double click).
            db.ChangeTracker.Clear();
            return await FindByIdempotencyKeyAsync(idempotencyKey, ct) ?? throw new StateConflictException("invalid_state", "The resume could not be created just now. Wait a minute, then try again.");
        }
    }

    public async Task<WithETag<SaveResultDto>> SaveAsync(Guid id, SaveResumeRequest request, string? ifMatch, CancellationToken ct)
    {
        var expected = RequireIfMatch(ifMatch);
        var resume = await Owned.Include(r => r.CurrentRevision).FirstOrDefaultAsync(r => r.Id == id, ct)
            ?? throw new NotFoundException("That resume");

        if (!resume.RowVersion.AsSpan().SequenceEqual(expected)) throw new StaleETagException();
        if (resume.Status == ResumeStatus.Archived)
            throw new StateConflictException("invalid_state", "Restore this resume before editing it.");
        if (request.Content is null) throw ValidationFailedException.For("content", "Content is required.");
        if (request.Design is null) throw ValidationFailedException.For("design", "Design is required.");

        var name = ValidateName(request.Name ?? resume.Name);
        var (contentJson, designJson, design, issues) = await PrepareSnapshotAsync(request.Content, request.Design, ct);

        var current = resume.CurrentRevision!;
        var revision = current;
        var contentChanged = contentJson != current.ContentJson || designJson != current.DesignJson;

        if (contentChanged)
        {
            revision = new ResumeRevision
            {
                Id = Guid.CreateVersion7(),
                ResumeId = resume.Id,
                RevisionNo = current.RevisionNo + 1,
                SchemaVersion = ResumeContent.CurrentSchemaVersion,
                ContentJson = contentJson,
                DesignJson = designJson,
                CreatedAt = UtcNow,
                CreatedBy = $"user:{currentUser.UserId}",
            };
            db.ResumeRevisions.Add(revision);
            resume.CurrentRevisionId = revision.Id;
            resume.CurrentRevision = revision;

            // Only so many earlier versions are kept: the oldest go. One that something else still points at stays.
            var oldest = revision.RevisionNo - MaxRevisions;
            if (oldest > 0)
                await db.ResumeRevisions
                    .Where(v => v.ResumeId == resume.Id && v.RevisionNo <= oldest && v.Id != current.Id)
                    .Where(v => !db.ExportJobs.Any(j => j.RevisionId == v.Id) && !db.ResumeSourceFiles.Any(f => f.RevisionId == v.Id))
                    .ExecuteDeleteAsync(ct);
        }

        if (contentChanged || name != resume.Name)
        {
            resume.Name = name;
            resume.UpdatedAt = UtcNow;
            await SaveWithConcurrencyCheckAsync(ct);
        }

        return new(new SaveResultDto(revision.Id, revision.RevisionNo, resume.UpdatedAt, design, issues), ETag.From(resume.RowVersion));
    }

    public async Task<WithETag<ResumeSummaryDto>> PatchAsync(Guid id, PatchResumeRequest request, string? ifMatch, CancellationToken ct)
    {
        var expected = RequireIfMatch(ifMatch);
        var resume = await Owned.Include(r => r.CurrentRevision).FirstOrDefaultAsync(r => r.Id == id, ct)
            ?? throw new NotFoundException("That resume");
        if (!resume.RowVersion.AsSpan().SequenceEqual(expected)) throw new StaleETagException();

        if (request.Name is not null) resume.Name = ValidateName(request.Name);
        if (request.TargetRole is not null) resume.TargetRole = ValidateTargetRole(request.TargetRole);
        resume.UpdatedAt = UtcNow;
        await SaveWithConcurrencyCheckAsync(ct);

        return new(ToSummary(resume, resume.CurrentRevision!.RevisionNo, null), ETag.From(resume.RowVersion));
    }

    public async Task<WithETag<ResumeDto>> DuplicateAsync(Guid id, DuplicateResumeRequest? request, CancellationToken ct)
    {
        var source = await Owned.AsNoTracking().Include(r => r.CurrentRevision).FirstOrDefaultAsync(r => r.Id == id, ct)
            ?? throw new NotFoundException("That resume");

        var revision = source.CurrentRevision!;
        if (request?.RevisionId is { } revisionId && revisionId != revision.Id)
        {
            revision = await db.ResumeRevisions.AsNoTracking()
                .FirstOrDefaultAsync(v => v.Id == revisionId && v.ResumeId == source.Id, ct)
                ?? throw new NotFoundException("That version");
        }

        var name = ValidateName(request?.Name ?? CopyName(source.Name));

        // Re-run the snapshot pipeline so a copy of an old revision is upgraded and re-validated.
        var (contentJson, designJson, _, _) = await PrepareSnapshotAsync(
            ContentJson.DeserializeContent(revision.ContentJson),
            ContentJson.DeserializeDesign(revision.DesignJson), ct, allowRetiredTemplate: true);

        var copy = await InsertResumeAsync(name, source.TargetRole, contentJson, designJson, idempotencyKey: null, ct);
        return new(ToDto(copy, copy.CurrentRevision!), ETag.From(copy.RowVersion));
    }

    public Task<ResumeSummaryDto> ArchiveAsync(Guid id, CancellationToken ct) => SetStatusAsync(id, ResumeStatus.Archived, ct);

    public Task<ResumeSummaryDto> RestoreAsync(Guid id, CancellationToken ct) => SetStatusAsync(id, ResumeStatus.Draft, ct);

    /// <summary>
    /// Permanent deletion (requirements-analysis §3 #16): only an archived resume can be deleted;
    /// revisions, export jobs and artifact files go with it.
    /// </summary>
    /// <param name="evenIfActive">
    /// Deleting from the library asks for the resume to be archived first. A resume deleted together with the job it was
    /// made for skips that step: the person has already confirmed that the job and its resumes are to go.
    /// </param>
    public async Task DeleteAsync(Guid id, CancellationToken ct, bool evenIfActive = false)
    {
        var resume = await Owned.FirstOrDefaultAsync(r => r.Id == id, ct) ?? throw new NotFoundException("That resume");
        if (resume.Status != ResumeStatus.Archived && !evenIfActive)
            throw new StateConflictException("not_archived", "Archive this resume before deleting it permanently.");

        var storageKeys = await db.Artifacts.Where(a => a.ExportJob!.ResumeId == id).Select(a => a.StorageKey).ToListAsync(ct);

        await using (var tx = await db.Database.BeginTransactionAsync(ct))
        {
            await db.ExportJobs.Where(j => j.ResumeId == id).ExecuteDeleteAsync(ct); // artifacts cascade
            resume.CurrentRevisionId = null;
            await db.SaveChangesAsync(ct);
            db.Resumes.Remove(resume); // revisions cascade
            await db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);
        }

        // Files are removed after the rows are gone; a leftover file is unreachable without its row.
        foreach (var key in storageKeys)
        {
            try { await artifactStore.DeleteAsync(key, ct); }
            catch (IOException) { /* purged later by the worker's cleanup */ }
        }
    }

    // ---- Helpers ------------------------------------------------------------------------

    private async Task<ResumeSummaryDto> SetStatusAsync(Guid id, string status, CancellationToken ct)
    {
        var resume = await Owned.Include(r => r.CurrentRevision).FirstOrDefaultAsync(r => r.Id == id, ct)
            ?? throw new NotFoundException("That resume");

        if (resume.Status != status)
        {
            resume.Status = status;
            resume.UpdatedAt = UtcNow;
            await db.SaveChangesAsync(ct);
        }

        return ToSummary(resume, resume.CurrentRevision!.RevisionNo, null);
    }

    /// <summary>Normalise → validate → serialise. Throws 422 on structural problems.</summary>
    private async Task<(string ContentJson, string DesignJson, ResumeDesign Design, IReadOnlyList<ContentIssue> Issues)> PrepareSnapshotAsync(
        ResumeContent content, ResumeDesign design, CancellationToken ct, bool allowRetiredTemplate = false)
    {
        var normalizedContent = ContentNormalizer.Normalize(content);
        var normalizedDesign = DesignRules.Normalize(design, normalizedContent);

        var errors = ContentValidator.Validate(normalizedContent);
        errors.Merge(DesignRules.Validate(normalizedDesign));

        if (errors.IsValid && !allowRetiredTemplate
            && !await templates.ExistsAsync(normalizedDesign.TemplateId, normalizedDesign.TemplateVersion, ct))
            errors.Add("design.templateId", "That template is no longer available. Choose another from the list.");

        var contentJson = ContentJson.Serialize(normalizedContent);
        if (System.Text.Encoding.UTF8.GetByteCount(contentJson) > ContentLimits.MaxContentBytes)
            errors.Add("content", "This resume is too long to save. Shorten the longest sections or remove an old role, then save again.");

        if (!errors.IsValid) throw new ValidationFailedException(errors.ToDictionary());

        return (contentJson, ContentJson.Serialize(normalizedDesign), normalizedDesign, ContentIssueAnalyzer.Analyze(normalizedContent));
    }

    /// <summary>Inserts resume + revision 1 atomically (two statements because of the mutual FK).</summary>
    private async Task<Resume> InsertResumeAsync(string name, string? targetRole, string contentJson, string designJson, string? idempotencyKey, CancellationToken ct)
    {
        if (await Owned.CountAsync(ct) >= MaxResumes)
            throw new StateConflictException("limit_reached", $"You can keep at most {MaxResumes} resumes. Delete some you no longer need.");
        var now = UtcNow;
        var resume = new Resume
        {
            Id = Guid.CreateVersion7(),
            UserId = currentUser.UserId,
            Name = name,
            TargetRole = targetRole,
            Status = ResumeStatus.Draft,
            IdempotencyKey = idempotencyKey,
            CreatedAt = now,
            UpdatedAt = now,
        };
        var revision = new ResumeRevision
        {
            Id = Guid.CreateVersion7(),
            ResumeId = resume.Id,
            RevisionNo = 1,
            SchemaVersion = ResumeContent.CurrentSchemaVersion,
            ContentJson = contentJson,
            DesignJson = designJson,
            CreatedAt = now,
            CreatedBy = $"user:{currentUser.UserId}",
        };

        await using var tx = await db.Database.BeginTransactionAsync(ct);
        db.Resumes.Add(resume);
        await db.SaveChangesAsync(ct);
        db.ResumeRevisions.Add(revision);
        resume.CurrentRevisionId = revision.Id;
        resume.CurrentRevision = revision;
        await db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);
        return resume;
    }

    private async Task<WithETag<ResumeDto>?> FindByIdempotencyKeyAsync(string key, CancellationToken ct)
    {
        var existing = await Owned.AsNoTracking().Include(r => r.CurrentRevision)
            .FirstOrDefaultAsync(r => r.IdempotencyKey == key, ct);
        return existing is null ? null : new(ToDto(existing, existing.CurrentRevision!), ETag.From(existing.RowVersion), Replayed: true);
    }

    private async Task SaveWithConcurrencyCheckAsync(CancellationToken ct)
    {
        try { await db.SaveChangesAsync(ct); }
        catch (DbUpdateConcurrencyException) { throw new StaleETagException(); }
        // Two saves at the same moment can also meet at the database before the version check does its work: the
        // later one's revision has the number the earlier one took (2601, 2627), or it is chosen to give way in a
        // deadlock (1205). Either way it lost to a save made elsewhere, and is told exactly that.
        catch (DbUpdateException e) when (e.InnerException is Microsoft.Data.SqlClient.SqlException { Number: 2601 or 2627 or 1205 }) { throw new StaleETagException(); }
    }

    private async Task<Dictionary<Guid, LatestExportDto>> LatestExportsAsync(List<Guid> resumeIds, CancellationToken ct)
    {
        if (resumeIds.Count == 0) return [];
        var now = UtcNow;

        var jobs = await db.ExportJobs.AsNoTracking()
            .Where(j => resumeIds.Contains(j.ResumeId) && j.Status == ExportStatus.Ready && (!(j.PageTarget != null && j.PageCount > j.PageTarget) || j.OverflowAccepted))
            .OrderByDescending(j => j.CreatedAt)
            .Select(j => new
            {
                j.Id,
                j.ResumeId,
                j.PageCount,
                RevisionNo = j.Revision!.RevisionNo,
                Artifacts = j.Artifacts.Where(a => a.Format != ExportFormats.Png && a.ExpiresAt > now)
                    .Select(a => new ArtifactRefDto(a.Id, a.Format)).ToList(),
            })
            .ToListAsync(ct);

        var result = new Dictionary<Guid, LatestExportDto>();
        foreach (var j in jobs)
        {
            if (j.Artifacts.Count > 0)
                result.TryAdd(j.ResumeId, new LatestExportDto(j.Id, j.RevisionNo, j.PageCount, j.Artifacts));
        }
        return result;
    }

    private static byte[] RequireIfMatch(string? ifMatch)
    {
        if (string.IsNullOrWhiteSpace(ifMatch)) throw new IfMatchRequiredException();
        if (!ETag.TryParse(ifMatch, out var expected)) throw new StaleETagException();
        return expected;
    }

    private static string ValidateName(string name)
    {
        name = TextSanitizer.SingleLine(name);
        if (name.Length == 0) throw ValidationFailedException.For("name", "Enter a name for this resume.");
        if (name.Length > MaxNameLength) throw ValidationFailedException.For("name", $"Name must be {MaxNameLength} characters or fewer.");
        return name;
    }

    private static string? ValidateTargetRole(string? targetRole)
    {
        var value = TextSanitizer.SingleLine(targetRole);
        if (value.Length > MaxNameLength) throw ValidationFailedException.For("targetRole", $"Target role must be {MaxNameLength} characters or fewer.");
        return value.Length == 0 ? null : value;
    }

    private static string CopyName(string name)
    {
        const string suffix = " (copy)";
        return name.Length + suffix.Length <= MaxNameLength ? name + suffix : name[..(MaxNameLength - suffix.Length)] + suffix;
    }

    private static ResumeDto ToDto(Resume resume, ResumeRevision revision)
    {
        var content = ContentJson.DeserializeContent(revision.ContentJson);
        var design = ContentJson.DeserializeDesign(revision.DesignJson);
        return new ResumeDto(resume.Id, resume.Name, resume.TargetRole, resume.Status, revision.Id, revision.RevisionNo,
            resume.UpdatedAt, content, design, ContentIssueAnalyzer.Analyze(content));
    }

    private static ResumeSummaryDto ToSummary(Resume resume, int revisionNo, LatestExportDto? latestExport) =>
        new(resume.Id, resume.Name, resume.TargetRole, resume.Status, revisionNo, resume.UpdatedAt, ETag.From(resume.RowVersion), latestExport);
}
