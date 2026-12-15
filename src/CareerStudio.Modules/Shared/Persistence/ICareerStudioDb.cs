using CareerStudio.Modules.Exports.DataObjects;
using CareerStudio.Modules.Identity.DataObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Profiles.DataObjects;
using CareerStudio.Modules.Resumes.DataObjects;
using CareerStudio.Modules.Templates.DataObjects;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.ChangeTracking;
using Microsoft.EntityFrameworkCore.Infrastructure;

namespace CareerStudio.Modules.Shared.Persistence;

/// <summary>The one database shared by all modules. Managers depend on this, not on the concrete context.</summary>
public interface ICareerStudioDb
{
    DbSet<User> Users { get; }
    DbSet<Resume> Resumes { get; }
    DbSet<ResumeRevision> ResumeRevisions { get; }
    DbSet<ResumeSourceFile> ResumeSourceFiles { get; }
    DbSet<Template> Templates { get; }
    DbSet<ExportJob> ExportJobs { get; }
    DbSet<Artifact> Artifacts { get; }
    DbSet<Profile> Profiles { get; }
    DbSet<ProfileSkill> ProfileSkills { get; }
    DbSet<ProfileExperience> ProfileExperiences { get; }
    DbSet<ProfileProject> ProfileProjects { get; }
    DbSet<ProfileEducation> ProfileEducation { get; }
    DbSet<ProfileCertification> ProfileCertifications { get; }
    DbSet<ProfileExperienceSkill> ProfileExperienceSkills { get; }
    DbSet<ProfileProjectSkill> ProfileProjectSkills { get; }
    DbSet<Position> Positions { get; }
    DbSet<PositionAnalysis> PositionAnalyses { get; }
    DbSet<PositionTailoring> PositionTailorings { get; }
    DatabaseFacade Database { get; }
    ChangeTracker ChangeTracker { get; }
    Task<int> SaveChangesAsync(CancellationToken cancellationToken = default);
}
