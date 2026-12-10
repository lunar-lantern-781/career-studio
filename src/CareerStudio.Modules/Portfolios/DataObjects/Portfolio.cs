using CareerStudio.Modules.Identity.DataObjects;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CareerStudio.Modules.Portfolios.DataObjects;

/// <summary>
/// One person's portfolio: a page about their work that they may publish at a public address (ADR 0042).
/// An account has at most one. It is theirs to edit whether or not it is published; only a published one can
/// be read by anyone else, and only by its address name. Removed with the account.
/// </summary>
public sealed class Portfolio
{
    public Guid UserId { get; set; }
    /// <summary>The name in its public address (/p/{slug}). Lower-case letters, digits and hyphens.</summary>
    public string Slug { get; set; } = "";
    /// <summary>What the page shows, as the person last saved it.</summary>
    public string ContentJson { get; set; } = "";
    /// <summary>The look of the page: one of <see cref="BusinessObjects.PortfolioRules.Designs"/>.</summary>
    public string Design { get; set; } = "";
    public bool Published { get; set; }
    /// <summary>Whether search engines may list the page. Off unless the person turns it on.</summary>
    public bool Searchable { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
    public DateTime? PublishedAt { get; set; }
}

internal sealed class PortfolioConfiguration : IEntityTypeConfiguration<Portfolio>
{
    public void Configure(EntityTypeBuilder<Portfolio> e)
    {
        e.ToTable("Portfolios");
        e.HasKey(x => x.UserId);
        e.Property(x => x.Slug).HasMaxLength(BusinessObjects.PortfolioRules.MaxSlug).IsRequired();
        e.HasIndex(x => x.Slug).IsUnique();
        e.Property(x => x.Design).HasMaxLength(20).IsRequired();
        e.Property(x => x.ContentJson).IsRequired();
        e.HasOne<User>().WithOne().HasForeignKey<Portfolio>(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}

/// <summary>A link shown on the page. Only ordinary web addresses are kept.</summary>
public sealed record PortfolioLink(string Label, string Url);

public sealed record PortfolioExperience(string Title, string Organisation, string Period, string Summary, IReadOnlyList<string> Points, bool Shown = true);

public sealed record PortfolioProject(string Name, string Description, string Url, IReadOnlyList<string> Technologies, bool Shown = true);

public sealed record PortfolioEducation(string Qualification, string Institution, string Period, bool Shown = true);

/// <summary>
/// Everything a portfolio page shows. Plain text throughout: nothing here is ever treated as markup. A phone
/// number has no place in it, and the email address is shown only if the person says so.
/// </summary>
public sealed record PortfolioContent
{
    public string Name { get; init; } = "";
    /// <summary>One line under the name: what the person does.</summary>
    public string Headline { get; init; } = "";
    public string Location { get; init; } = "";
    /// <summary>A short introduction, a paragraph or two.</summary>
    public string About { get; init; } = "";
    /// <summary>Shown as a "write to me" link only when <see cref="ShowEmail"/> is true.</summary>
    public string Email { get; init; } = "";
    public bool ShowEmail { get; init; }
    public IReadOnlyList<PortfolioLink> Links { get; init; } = [];
    public IReadOnlyList<string> Skills { get; init; } = [];
    public IReadOnlyList<PortfolioProject> Projects { get; init; } = [];
    public IReadOnlyList<PortfolioExperience> Experience { get; init; } = [];
    public IReadOnlyList<PortfolioEducation> Education { get; init; } = [];
}

/// <param name="Url">The path of the public page, when there is a portfolio.</param>
/// <param name="FromResume">True when this is a suggestion made from the resume and profile and nothing is saved yet.</param>
public sealed record PortfolioDto(bool Exists, bool FromResume, string Slug, string Design, bool Published, bool Searchable, PortfolioContent Content,
    string? Url, DateTime? UpdatedAt, DateTime? PublishedAt, IReadOnlyList<string> Designs);

public sealed record SavePortfolioRequest(string? Slug, string? Design, bool? Searchable, PortfolioContent? Content);

public sealed record PublishPortfolioRequest(bool? Published);

/// <summary>What anyone may see of a published portfolio: the page's content and look, and nothing about the account.</summary>
public sealed record PublicPortfolioDto(string Slug, string Design, bool Searchable, PortfolioContent Content, DateTime UpdatedAt);
