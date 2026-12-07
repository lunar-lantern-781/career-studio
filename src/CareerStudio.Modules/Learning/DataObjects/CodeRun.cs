using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CareerStudio.Modules.Learning.DataObjects;

/// <summary>How many programs were run: by one account on one day, and by everyone on one day. No code is kept.</summary>
public sealed class CodeRunUse
{
    /// <summary>An account's id, or "all".</summary>
    public string Scope { get; set; } = "";
    /// <summary>The day, yyyy-MM-dd (UTC).</summary>
    public string Day { get; set; } = "";
    public int Count { get; set; }
}

internal sealed class CodeRunUseConfiguration : IEntityTypeConfiguration<CodeRunUse>
{
    public void Configure(EntityTypeBuilder<CodeRunUse> e)
    {
        e.ToTable("CodeRunUses");
        e.HasKey(x => new { x.Scope, x.Day });
        e.Property(x => x.Scope).HasMaxLength(40);
        e.Property(x => x.Day).HasMaxLength(10);
    }
}

/// <param name="Language">The application's name for the language: csharp, java, python, javascript, typescript, go, cpp, sql.</param>
public sealed record RunCodeRequest(string? Language, string? Code, string? Stdin);

/// <param name="Configured">False when this copy has no code-running service.</param>
public sealed record CodeRunnerStatusDto(bool Configured, IReadOnlyList<string> Languages, int RunsLeftToday);

public sealed record CodeRunDto(string Outcome, string Stdout, string Stderr, string CompileOutput, int? TimeMs, int RunsLeftToday);
