using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CareerStudio.Modules.Profiles.DataObjects;

/// <summary>What every record on the profile has in common, so delete and reorder are written once.</summary>
public interface IProfileRecord
{
    Guid Id { get; set; }
    Guid ProfileId { get; set; }
    int Position { get; set; }
}

/// <summary>A job held (ADR 0054). Months are YYYY-MM text, like resume content; null means unknown, never guessed.</summary>
public sealed class ProfileExperience : IProfileRecord
{
    public Guid Id { get; set; }
    public Guid ProfileId { get; set; }
    public string Employer { get; set; } = "";
    public string? Client { get; set; }
    public string Title { get; set; } = "";
    public string? Location { get; set; }
    public string? Start { get; set; }
    public string? End { get; set; }
    public bool IsCurrent { get; set; }
    public List<string> Bullets { get; set; } = [];
    public string Source { get; set; } = "manual";
    public int Position { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

public sealed class ProfileProject : IProfileRecord
{
    public Guid Id { get; set; }
    public Guid ProfileId { get; set; }
    public string Kind { get; set; } = "";
    public string Title { get; set; } = "";
    public string? Role { get; set; }
    /// <summary>The client of a freelance project, as typed. Nothing is looked up.</summary>
    public string? Client { get; set; }
    public string? Description { get; set; }
    public string? Start { get; set; }
    public string? End { get; set; }
    public bool IsCurrent { get; set; }
    public string? RepositoryUrl { get; set; }
    public string? LiveUrl { get; set; }
    /// <summary>The job this project was done in. No cascade (a second path from the profile); the manager clears it.</summary>
    public Guid? ExperienceId { get; set; }
    public string Source { get; set; } = "manual";
    public int Position { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

public sealed class ProfileEducation : IProfileRecord
{
    public Guid Id { get; set; }
    public Guid ProfileId { get; set; }
    public string Institution { get; set; } = "";
    public string? Degree { get; set; }
    public string? Field { get; set; }
    public string? Start { get; set; }
    public string? Graduation { get; set; }
    public string? Honors { get; set; }
    public string Source { get; set; } = "manual";
    public int Position { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

public sealed class ProfileCertification : IProfileRecord
{
    public Guid Id { get; set; }
    public Guid ProfileId { get; set; }
    public string Name { get; set; } = "";
    public string? Issuer { get; set; }
    public string? Earned { get; set; }
    public string? Expires { get; set; }
    public string? CredentialUrl { get; set; }
    public string Source { get; set; } = "manual";
    public int Position { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

/// <summary>A skill used in a job. Removed with the job (cascade); the skill side has no cascade, so the manager deletes these first.</summary>
public sealed class ProfileExperienceSkill
{
    public Guid ExperienceId { get; set; }
    public Guid ProfileSkillId { get; set; }
}

public sealed class ProfileProjectSkill
{
    public Guid ProjectId { get; set; }
    public Guid ProfileSkillId { get; set; }
}

internal sealed class ProfileExperienceConfiguration : IEntityTypeConfiguration<ProfileExperience>
{
    public void Configure(EntityTypeBuilder<ProfileExperience> e)
    {
        e.ToTable("ProfileExperiences");
        e.Property(x => x.Id).ValueGeneratedNever();
        e.Property(x => x.Employer).HasMaxLength(200).IsRequired();
        e.Property(x => x.Client).HasMaxLength(200);
        e.Property(x => x.Title).HasMaxLength(200).IsRequired();
        e.Property(x => x.Location).HasMaxLength(200);
        e.Property(x => x.Start).HasMaxLength(7);
        e.Property(x => x.End).HasMaxLength(7);
        e.Property(x => x.Source).HasMaxLength(20).IsRequired();
        e.HasOne<Profile>().WithMany().HasForeignKey(x => x.ProfileId).OnDelete(DeleteBehavior.Cascade);
        e.HasIndex(x => new { x.ProfileId, x.Position });
    }
}

internal sealed class ProfileProjectConfiguration : IEntityTypeConfiguration<ProfileProject>
{
    public void Configure(EntityTypeBuilder<ProfileProject> e)
    {
        e.ToTable("ProfileProjects");
        e.Property(x => x.Id).ValueGeneratedNever();
        e.Property(x => x.Kind).HasMaxLength(20).IsRequired();
        e.Property(x => x.Title).HasMaxLength(200).IsRequired();
        e.Property(x => x.Role).HasMaxLength(200);
        e.Property(x => x.Client).HasMaxLength(200);
        e.Property(x => x.Description).HasMaxLength(4000);
        e.Property(x => x.Start).HasMaxLength(7);
        e.Property(x => x.End).HasMaxLength(7);
        e.Property(x => x.RepositoryUrl).HasMaxLength(400);
        e.Property(x => x.LiveUrl).HasMaxLength(400);
        e.Property(x => x.Source).HasMaxLength(20).IsRequired();
        e.HasOne<Profile>().WithMany().HasForeignKey(x => x.ProfileId).OnDelete(DeleteBehavior.Cascade);
        e.HasOne<ProfileExperience>().WithMany().HasForeignKey(x => x.ExperienceId).OnDelete(DeleteBehavior.NoAction);
        e.HasIndex(x => new { x.ProfileId, x.Position });
        e.HasIndex(x => x.ExperienceId);
    }
}

internal sealed class ProfileEducationConfiguration : IEntityTypeConfiguration<ProfileEducation>
{
    public void Configure(EntityTypeBuilder<ProfileEducation> e)
    {
        e.ToTable("ProfileEducation");
        e.Property(x => x.Id).ValueGeneratedNever();
        e.Property(x => x.Institution).HasMaxLength(200).IsRequired();
        e.Property(x => x.Degree).HasMaxLength(200);
        e.Property(x => x.Field).HasMaxLength(200);
        e.Property(x => x.Start).HasMaxLength(7);
        e.Property(x => x.Graduation).HasMaxLength(7);
        e.Property(x => x.Honors).HasMaxLength(300);
        e.Property(x => x.Source).HasMaxLength(20).IsRequired();
        e.HasOne<Profile>().WithMany().HasForeignKey(x => x.ProfileId).OnDelete(DeleteBehavior.Cascade);
        e.HasIndex(x => new { x.ProfileId, x.Position });
    }
}

internal sealed class ProfileCertificationConfiguration : IEntityTypeConfiguration<ProfileCertification>
{
    public void Configure(EntityTypeBuilder<ProfileCertification> e)
    {
        e.ToTable("ProfileCertifications");
        e.Property(x => x.Id).ValueGeneratedNever();
        e.Property(x => x.Name).HasMaxLength(200).IsRequired();
        e.Property(x => x.Issuer).HasMaxLength(200);
        e.Property(x => x.Earned).HasMaxLength(7);
        e.Property(x => x.Expires).HasMaxLength(7);
        e.Property(x => x.CredentialUrl).HasMaxLength(400);
        e.Property(x => x.Source).HasMaxLength(20).IsRequired();
        e.HasOne<Profile>().WithMany().HasForeignKey(x => x.ProfileId).OnDelete(DeleteBehavior.Cascade);
        e.HasIndex(x => new { x.ProfileId, x.Position });
    }
}

internal sealed class ProfileExperienceSkillConfiguration : IEntityTypeConfiguration<ProfileExperienceSkill>
{
    public void Configure(EntityTypeBuilder<ProfileExperienceSkill> e)
    {
        e.ToTable("ProfileExperienceSkills");
        e.HasKey(x => new { x.ExperienceId, x.ProfileSkillId });
        e.HasOne<ProfileExperience>().WithMany().HasForeignKey(x => x.ExperienceId).OnDelete(DeleteBehavior.Cascade);
        e.HasOne<ProfileSkill>().WithMany().HasForeignKey(x => x.ProfileSkillId).OnDelete(DeleteBehavior.NoAction);
        e.HasIndex(x => x.ProfileSkillId);
    }
}

internal sealed class ProfileProjectSkillConfiguration : IEntityTypeConfiguration<ProfileProjectSkill>
{
    public void Configure(EntityTypeBuilder<ProfileProjectSkill> e)
    {
        e.ToTable("ProfileProjectSkills");
        e.HasKey(x => new { x.ProjectId, x.ProfileSkillId });
        e.HasOne<ProfileProject>().WithMany().HasForeignKey(x => x.ProjectId).OnDelete(DeleteBehavior.Cascade);
        e.HasOne<ProfileSkill>().WithMany().HasForeignKey(x => x.ProfileSkillId).OnDelete(DeleteBehavior.NoAction);
        e.HasIndex(x => x.ProfileSkillId);
    }
}
