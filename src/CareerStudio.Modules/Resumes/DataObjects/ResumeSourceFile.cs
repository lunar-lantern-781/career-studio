using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CareerStudio.Modules.Resumes.DataObjects;

/// <summary>
/// The Word file a resume's formatting comes from: the person's own upload for a base resume, or the tailored
/// copy made from it. It belongs to one revision of the resume; once the resume's content changes it no longer
/// matches and is ignored (the standard layout is used instead).
/// </summary>
public sealed class ResumeSourceFile
{
    public Guid ResumeId { get; set; }
    /// <summary>The revision whose wording this file contains.</summary>
    public Guid RevisionId { get; set; }
    public string FileName { get; set; } = "";
    public byte[] Content { get; set; } = [];
    public DateTime CreatedAt { get; set; }
}

internal sealed class ResumeSourceFileConfiguration : IEntityTypeConfiguration<ResumeSourceFile>
{
    public void Configure(EntityTypeBuilder<ResumeSourceFile> e)
    {
        e.HasKey(x => x.ResumeId);
        e.Property(x => x.FileName).HasMaxLength(200).IsRequired();
        e.Property(x => x.Content).IsRequired();
        e.HasOne<Resume>().WithOne().HasForeignKey<ResumeSourceFile>(x => x.ResumeId).OnDelete(DeleteBehavior.Cascade);
    }
}
