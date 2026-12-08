using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CareerStudio.Modules.Learning.DataObjects;

/// <summary>
/// A lesson written by AI into the Learning Studio's lesson shape (ADR 0030). It is written once and kept, so
/// reading it never calls AI. It starts as a draft that only the owner sees, and is shown to everyone only
/// after the owner has looked at it and published it.
/// </summary>
public sealed class GeneratedLesson
{
    public Guid Id { get; set; }
    /// <summary>The lesson's address name, unique among generated lessons.</summary>
    public string Slug { get; set; } = "";
    public string CourseKey { get; set; } = "";
    public string ModuleKey { get; set; } = "";
    public string Title { get; set; } = "";
    /// <summary>The lesson as the web application reads it. Checked by LessonRules before it is stored.</summary>
    public string LessonJson { get; set; } = "";
    public string Status { get; set; } = LessonStatus.Draft;
    public string? Model { get; set; }
    public Guid CreatedByUserId { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? PublishedAt { get; set; }
}

public static class LessonStatus
{
    public const string Draft = "draft";
    public const string Published = "published";
}

internal sealed class GeneratedLessonConfiguration : IEntityTypeConfiguration<GeneratedLesson>
{
    public void Configure(EntityTypeBuilder<GeneratedLesson> e)
    {
        e.ToTable("GeneratedLessons");
        e.HasKey(x => x.Id);
        e.Property(x => x.Slug).HasMaxLength(LearningLimits.MaxSlug);
        e.HasIndex(x => x.Slug).IsUnique();
        e.Property(x => x.CourseKey).HasMaxLength(40);
        e.Property(x => x.ModuleKey).HasMaxLength(40);
        e.Property(x => x.Title).HasMaxLength(120);
        e.Property(x => x.Status).HasMaxLength(20);
        e.Property(x => x.Model).HasMaxLength(80);
        e.Property(x => x.LessonJson).IsRequired();
        e.HasIndex(x => new { x.Status, x.CourseKey });
    }
}

/// <param name="Lesson">The lesson itself, in the web application's lesson shape.</param>
public sealed record GeneratedLessonDto(Guid Id, string Slug, string Course, string Module, string Title, string Status, string? Model, DateTime CreatedAt, System.Text.Json.Nodes.JsonNode Lesson);

/// <param name="Course">The course's address name, and <paramref name="CourseTitle"/> its name as people read it.</param>
/// <param name="Kind">"code" for a lesson that steps through a program, "system" for one drawn as boxes and lines.</param>
/// <param name="Topic">What the lesson should teach, in the owner's words.</param>
/// <param name="Existing">Names and titles of lessons there already are, so this one neither repeats nor collides with them.</param>
public sealed record WriteLessonRequest(string? Course, string? CourseTitle, string? Module, string? ModuleTitle, string? Kind, string? Topic, List<ExistingLesson?>? Existing);

public sealed record ExistingLesson(string? Slug, string? Title);
