using CareerStudio.Modules.Exports.DataObjects;
using CareerStudio.Modules.Identity.DataObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Profiles.DataObjects;
using CareerStudio.Modules.Resumes.DataObjects;
using CareerStudio.Modules.Templates.DataObjects;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.Modules.Shared.Persistence;

public sealed class CareerStudioDbContext(DbContextOptions<CareerStudioDbContext> options)
    : DbContext(options), ICareerStudioDb
{
    public DbSet<User> Users => Set<User>();
    public DbSet<Resume> Resumes => Set<Resume>();
    public DbSet<ResumeRevision> ResumeRevisions => Set<ResumeRevision>();
    public DbSet<ResumeSourceFile> ResumeSourceFiles => Set<ResumeSourceFile>();
    public DbSet<Template> Templates => Set<Template>();
    public DbSet<ExportJob> ExportJobs => Set<ExportJob>();
    public DbSet<Artifact> Artifacts => Set<Artifact>();
    public DbSet<Profile> Profiles => Set<Profile>();
    public DbSet<ProfileSkill> ProfileSkills => Set<ProfileSkill>();
    public DbSet<ProfileExperience> ProfileExperiences => Set<ProfileExperience>();
    public DbSet<ProfileProject> ProfileProjects => Set<ProfileProject>();
    public DbSet<ProfileEducation> ProfileEducation => Set<ProfileEducation>();
    public DbSet<ProfileCertification> ProfileCertifications => Set<ProfileCertification>();
    public DbSet<ProfileExperienceSkill> ProfileExperienceSkills => Set<ProfileExperienceSkill>();
    public DbSet<ProfileProjectSkill> ProfileProjectSkills => Set<ProfileProjectSkill>();
    public DbSet<Position> Positions => Set<Position>();
    public DbSet<PositionAnalysis> PositionAnalyses => Set<PositionAnalysis>();
    public DbSet<PositionTailoring> PositionTailorings => Set<PositionTailoring>();

    // Each module keeps its table mapping next to its data objects (…/DataObjects/*Configuration).
    protected override void OnModelCreating(ModelBuilder b)
    {
        b.ApplyConfigurationsFromAssembly(typeof(CareerStudioDbContext).Assembly);
        // SQL Server's JSON_VALUE, so the Jobs list reads a few short values of a stored listing without reading the listing. A function, not a table or a column: no migration.
        b.HasDbFunction(typeof(Jobs.Managers.JsonText).GetMethod(nameof(Jobs.Managers.JsonText.Value), [typeof(string), typeof(string)])!).HasName("JSON_VALUE").IsBuiltIn();
        b.HasDbFunction(typeof(Jobs.Managers.JsonText).GetMethod(nameof(Jobs.Managers.JsonText.IsJson), [typeof(string)])!).HasName("ISJSON").IsBuiltIn();
    }
}
