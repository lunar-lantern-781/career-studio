using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CareerStudio.Modules.Identity.DataObjects;

public sealed class User
{
    public Guid Id { get; set; }
    public string Email { get; set; } = "";
    public string AuthProviderId { get; set; } = "";
    public DateTime CreatedAt { get; set; }
}

internal sealed class UserConfiguration : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> e)
    {
        e.Property(x => x.Id).ValueGeneratedNever();
        e.Property(x => x.Email).HasMaxLength(320).IsRequired();
        e.Property(x => x.AuthProviderId).HasMaxLength(200).IsRequired();
        e.HasIndex(x => x.Email).IsUnique();
        e.HasIndex(x => x.AuthProviderId).IsUnique();
    }
}
