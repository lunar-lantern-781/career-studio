using CareerStudio.Modules.Resumes.DataObjects;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Profiles.DataObjects;
using CareerStudio.Modules.Resumes.Managers;
using CareerStudio.Modules.Shared;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.Modules.Profiles.Managers;

/// <summary>
/// "Fill from my base resume" and applying a reviewed import (ADR 0054). The proposal stores nothing and uses no AI;
/// applying adds or updates the items the person chose, in one save, and never deletes anything.
/// </summary>
public sealed class ProfileImportRecordsManager(
    ICareerStudioDb db, Identity.Managers.ICurrentUser currentUser, ProfileManager profiles, ProfileRecordsManager records, ResumeManager resumes, RuleBasedResumeExtractor scanner, TimeProvider clock)
{
    public async Task<ResumeImportDto> PreviewBaseResumeAsync(CancellationToken ct)
    {
        ProfileRecordsManager.RequireAccount(currentUser);
        var current = (await profiles.GetAsync(ct)).Value;
        if (current.BaseResume is null) throw new NotFoundException("Your base resume");
        var content = (await resumes.GetAsync(current.BaseResume.Id, ct)).Value.Content;
        var mapped = ProfileImportRecords.FromResume(content, text => scanner.FindMentions(text).Select(m => m.Name).ToList());
        var marked = ProfileImportRecords.Mark(mapped.Records, current);
        return new ResumeImportDto(null, null, null, [], "base-resume", mapped.Warnings, null, marked);
    }

    public Task<WithETag<ProfileDto>> ApplyAsync(ApplyProfileImportRequest? request, string? ifMatch, CancellationToken ct)
    {
        ProfileRecordsManager.RequireAccount(currentUser);
        var body = ProfileRecordsManager.Body(request);
        var source = body.Source?.Trim().ToLowerInvariant() switch
        {
            null or "" or RecordSources.Resume => RecordSources.Resume,
            RecordSources.BaseResume => RecordSources.BaseResume,
            _ => throw ValidationFailedException.For("source", "Choose where this comes from, from the list."),
        };
        var now = clock.GetUtcNow().UtcDateTime;
        var today = new Resumes.BusinessObjects.YearMonth(now.Year, now.Month);
        return records.WriteAsync(ifMatch, async (p, pruned) =>
        {
            var errors = new ValidationErrors();
            (ProfileLinksDto Clean, ValidationErrors Errors)? links = body.Links is null ? null : ProfileRecordRules.Links(body.Links);
            if (links is { } l) errors.Merge(l.Errors);

            var exp = Check(body.Experience, "experience", i => ProfileRecordRules.Experience(i, today), ProfileRecordLimits.MaxExperience, await db.ProfileExperiences.CountAsync(x => x.ProfileId == p.Id, ct), errors);
            var proj = Check(body.Projects, "projects", i => ProfileRecordRules.Project(i, today), ProfileRecordLimits.MaxProjects, await db.ProfileProjects.CountAsync(x => x.ProfileId == p.Id, ct), errors);
            var edu = Check(body.Education, "education", ProfileRecordRules.Education, ProfileRecordLimits.MaxEducation, await db.ProfileEducation.CountAsync(x => x.ProfileId == p.Id, ct), errors);
            var cert = Check(body.Certifications, "certifications", ProfileRecordRules.Certification, ProfileRecordLimits.MaxCertifications, await db.ProfileCertifications.CountAsync(x => x.ProfileId == p.Id, ct), errors);
            if (!errors.IsValid) throw new ValidationFailedException(errors.ToDictionary());

            if (links is { } given)
            {
                p.LinkedinUrl = given.Clean.Linkedin ?? p.LinkedinUrl;
                p.GithubUrl = given.Clean.Github ?? p.GithubUrl;
                p.PortfolioUrl = given.Clean.Portfolio ?? p.PortfolioUrl;
                p.WebsiteUrl = given.Clean.Website ?? p.WebsiteUrl;
            }

            var jobIds = new Dictionary<string, Guid>(StringComparer.Ordinal);
            foreach (var (item, clean) in exp)
            {
                var existing = item.ReplaceId is { } id ? await db.ProfileExperiences.FirstOrDefaultAsync(x => x.Id == id && x.ProfileId == p.Id, ct) ?? throw new NotFoundException("That job entry") : null;
                var row = await records.StageExperienceAsync(p, existing, clean, existing?.Source ?? source, pruned, ct, Chosen(item.Fields));
                if (item.Key is { Length: > 0 } key) jobIds[key] = row.Id;
            }
            foreach (var (item, clean) in proj)
            {
                var existing = item.ReplaceId is { } id ? await db.ProfileProjects.FirstOrDefaultAsync(x => x.Id == id && x.ProfileId == p.Id, ct) ?? throw new NotFoundException("That project") : null;
                var job = item.ExperienceKey is { } k && jobIds.TryGetValue(k, out var found) ? found : clean.ExperienceId;
                await records.StageProjectAsync(p, existing, clean, existing?.Source ?? source, job, pruned, ct, Chosen(item.Fields));
            }
            foreach (var (item, clean) in edu)
            {
                var existing = item.ReplaceId is { } id ? await db.ProfileEducation.FirstOrDefaultAsync(x => x.Id == id && x.ProfileId == p.Id, ct) ?? throw new NotFoundException("That education entry") : null;
                await records.StageEducationAsync(p, existing, clean, existing?.Source ?? source, ct, Chosen(item.Fields));
            }
            foreach (var (item, clean) in cert)
            {
                var existing = item.ReplaceId is { } id ? await db.ProfileCertifications.FirstOrDefaultAsync(x => x.Id == id && x.ProfileId == p.Id, ct) ?? throw new NotFoundException("That certification") : null;
                await records.StageCertificationAsync(p, existing, clean, existing?.Source ?? source, ct, Chosen(item.Fields));
            }
        }, ct);
    }

    /// <summary>The fields the person chose to take from the import for an existing record. Others keep what is there; blanks are filled.</summary>
    private static HashSet<string> Chosen(IEnumerable<string>? fields) => new(fields ?? [], StringComparer.OrdinalIgnoreCase);

    private static List<(ApplyItem<T> Item, T Clean)> Check<T>(List<ApplyItem<T>>? items, string path, Func<T, (T Clean, ValidationErrors Errors)> rules, int max, int existing, ValidationErrors errors)
        where T : class
    {
        var ok = new List<(ApplyItem<T>, T)>();
        items ??= [];
        if (existing + items.Count(i => i.ReplaceId is null) > max) errors.Add(path, $"You can keep at most {max} {ProfileRecordsManager.Noun(path)}. Delete one you no longer need to add another.");
        for (var n = 0; n < items.Count; n++)
        {
            if (items[n]?.Item is not { } item) { errors.Add($"{path}[{n}]", "Send the details to add."); continue; }
            var (clean, e) = rules(item);
            errors.Merge(e, $"{path}[{n}].");
            if (e.IsValid) ok.Add((items[n], clean));
        }
        return ok;
    }
}
