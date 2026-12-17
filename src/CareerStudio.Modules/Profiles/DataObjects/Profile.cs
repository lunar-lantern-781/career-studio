using CareerStudio.Modules.Identity.DataObjects;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CareerStudio.Modules.Profiles.DataObjects;

/// <summary>What the system knows about one person, independent of any resume's wording or layout. One per user.</summary>
public sealed class Profile
{
    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public string? FullName { get; set; }
    /// <summary>The position held now (as opposed to <see cref="TargetRole"/>, the one being aimed for).</summary>
    public string? CurrentTitle { get; set; }
    /// <summary>The client (or employer) worked for now.</summary>
    public string? CurrentClient { get; set; }
    public string? TargetRole { get; set; }
    /// <summary>Catalogue code of the chosen role (see RoleCatalog), if the role was picked from it.</summary>
    public string? RoleCode { get; set; }
    public string? Seniority { get; set; }
    /// <summary>The base resume, if one has been set. Not a foreign key: if that resume is deleted this simply stops resolving.</summary>
    public Guid? BaseResumeId { get; set; }
    /// <summary>Standing answers for recruiters, in the person's own words. Used only in replies they ask for.</summary>
    public string? WorkAuthorization { get; set; }
    public string? Availability { get; set; }
    public string? LocationPreference { get; set; }
    /// <summary>The kind of job being looked for: one of <c>JobTypes.Choices</c>; null means no preference (all).</summary>
    public string? JobType { get; set; }
    public string? LinkedinUrl { get; set; }
    public string? GithubUrl { get; set; }
    public string? PortfolioUrl { get; set; }
    public string? WebsiteUrl { get; set; }
    public List<ProfileSkill> Skills { get; set; } = [];
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public byte[] RowVersion { get; set; } = [];
}

public sealed class ProfileSkill
{
    public Guid Id { get; set; }
    public Guid ProfileId { get; set; }
    public string Name { get; set; } = "";
    public string Kind { get; set; } = "";
    public string? Group { get; set; }
    public string Level { get; set; } = "";
    public int? Years { get; set; }
    public bool IsTopStrength { get; set; }
    public string Source { get; set; } = "";
    public int Position { get; set; }
}

internal sealed class ProfileConfiguration : IEntityTypeConfiguration<Profile>
{
    public void Configure(EntityTypeBuilder<Profile> e)
    {
        e.Property(x => x.Id).ValueGeneratedNever();
        e.Property(x => x.FullName).HasMaxLength(200);
        e.Property(x => x.CurrentTitle).HasMaxLength(200);
        e.Property(x => x.CurrentClient).HasMaxLength(200);
        e.Property(x => x.TargetRole).HasMaxLength(200);
        e.Property(x => x.RoleCode).HasMaxLength(10);
        e.Property(x => x.Seniority).HasMaxLength(20);
        e.Property(x => x.WorkAuthorization).HasMaxLength(200);
        e.Property(x => x.Availability).HasMaxLength(200);
        e.Property(x => x.LocationPreference).HasMaxLength(200);
        e.Property(x => x.JobType).HasMaxLength(12);
        e.Property(x => x.LinkedinUrl).HasMaxLength(400);
        e.Property(x => x.GithubUrl).HasMaxLength(400);
        e.Property(x => x.PortfolioUrl).HasMaxLength(400);
        e.Property(x => x.WebsiteUrl).HasMaxLength(400);
        e.Property(x => x.RowVersion).IsRowVersion();
        e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        e.HasMany(x => x.Skills).WithOne().HasForeignKey(x => x.ProfileId).OnDelete(DeleteBehavior.Cascade);
        e.HasIndex(x => x.UserId).IsUnique();
    }
}

internal sealed class ProfileSkillConfiguration : IEntityTypeConfiguration<ProfileSkill>
{
    public void Configure(EntityTypeBuilder<ProfileSkill> e)
    {
        e.Property(x => x.Id).ValueGeneratedNever();
        e.Property(x => x.Name).HasMaxLength(80).IsRequired();
        e.Property(x => x.Kind).HasMaxLength(20).IsRequired();
        e.Property(x => x.Group).HasMaxLength(100);
        e.Property(x => x.Level).HasMaxLength(20).IsRequired();
        e.Property(x => x.Source).HasMaxLength(20).IsRequired();
        e.HasIndex(x => new { x.ProfileId, x.Position });
    }
}
