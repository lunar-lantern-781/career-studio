using CareerStudio.Modules.Identity.DataObjects;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CareerStudio.Modules.Learning.DataObjects;

/// <summary>
/// How far one person has got in one lesson of the Learning Studio. The lessons themselves are part of the
/// web application, so a lesson is known here only by its address name (slug). Removed with the account.
/// </summary>
public sealed class LessonProgress
{
    public Guid UserId { get; set; }
    public string LessonSlug { get; set; } = "";
    /// <summary>The furthest step reached, counting from 1. It only ever goes up.</summary>
    public int Step { get; set; }
    /// <summary>The last step was reached. Once true it stays true.</summary>
    public bool Done { get; set; }
    public DateTime UpdatedAt { get; set; }
}

internal sealed class LessonProgressConfiguration : IEntityTypeConfiguration<LessonProgress>
{
    public void Configure(EntityTypeBuilder<LessonProgress> e)
    {
        e.ToTable("LessonProgress");
        e.HasKey(x => new { x.UserId, x.LessonSlug });
        e.Property(x => x.LessonSlug).HasMaxLength(LearningLimits.MaxSlug);
        e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}

public static class LearningLimits
{
    public const int MaxSlug = 80;
    /// <summary>More steps than any lesson may have; a larger number is a mistake or mischief.</summary>
    public const int MaxStep = 50;
    /// <summary>More lessons than the course will have for a long time: a cap on what one account can store.</summary>
    public const int MaxLessons = 500;
}

public sealed record LessonProgressDto(string Lesson, int Step, bool Done, DateTime UpdatedAt);

/// <param name="Step">The step reached, counting from 1.</param>
/// <param name="Done">True when it is the lesson's last step.</param>
public sealed record SaveLessonProgressRequest(int? Step, bool? Done);
