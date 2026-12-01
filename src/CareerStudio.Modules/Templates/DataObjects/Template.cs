using CareerStudio.Modules.Templates.BusinessObjects;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CareerStudio.Modules.Templates.DataObjects;

public sealed class Template
{
    public Guid Id { get; set; }
    public string Key { get; set; } = "";
    public int Version { get; set; }
    public string Name { get; set; } = "";
    public string DefaultsJson { get; set; } = "";
    public bool IsActive { get; set; }
}

public sealed record TemplateDto(string Key, int Version, string Name, ResumeDesign Defaults);

internal sealed class TemplateConfiguration : IEntityTypeConfiguration<Template>
{
    public void Configure(EntityTypeBuilder<Template> e)
    {
        e.Property(x => x.Id).ValueGeneratedNever();
        e.Property(x => x.Key).HasMaxLength(50).IsRequired();
        e.Property(x => x.Name).HasMaxLength(100).IsRequired();
        e.Property(x => x.DefaultsJson).IsRequired();
        e.HasIndex(x => new { x.Key, x.Version }).IsUnique();
    }
}
