using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CareerStudio.Modules.Identity.DataObjects;

public sealed class User
{
    public Guid Id { get; set; }
    public string Email { get; set; } = "";
    public string AuthProviderId { get; set; } = "";
    public DateTime CreatedAt { get; set; }

    /// <summary>A salted, slow hash of the password; null for an account that signs in another way.</summary>
    public string? PasswordHash { get; set; }
    /// <summary>Changes whenever the password does, which ends every session opened before the change.</summary>
    public string SecurityStamp { get; set; } = "";
    public int FailedSignIns { get; set; }
    public DateTime? LockedUntil { get; set; }
    public DateTime? LastSignInAt { get; set; }
    /// <summary>When the person proved the address is theirs by opening a link sent to it; null until then.</summary>
    public DateTime? EmailVerifiedAt { get; set; }
}

/// <summary>
/// A one-time link sent by email: to confirm an address or to set a new password. Only a hash of the link's
/// secret is kept, so reading this table does not let anyone use a link.
/// </summary>
public sealed class AccountToken
{
    public const string Verify = "verify";
    /// <summary>Finishes an account started with a name and an email address: the link leads to choosing a password.</summary>
    public const string Signup = "signup";
    public const string Reset = "reset";

    public Guid Id { get; set; }
    public Guid UserId { get; set; }
    public string Purpose { get; set; } = "";
    public string TokenHash { get; set; } = "";
    public DateTime CreatedAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public DateTime? UsedAt { get; set; }
}

/// <summary>
/// What a person entered when they asked for an account, kept until they open the emailed link and choose a
/// password. If they never do, it is removed with the unfinished account. The resume file stays here after
/// that only until they have read it into their profile, or said they do not want it.
/// </summary>
public sealed class Signup
{
    public Guid UserId { get; set; }
    public string FirstName { get; set; } = "";
    public string LastName { get; set; } = "";
    public string? Location { get; set; }
    public byte[]? ResumeFile { get; set; }
    public string? ResumeFileName { get; set; }
    public DateTime CreatedAt { get; set; }
}

internal sealed class SignupConfiguration : IEntityTypeConfiguration<Signup>
{
    public void Configure(EntityTypeBuilder<Signup> e)
    {
        e.HasKey(x => x.UserId);
        e.Property(x => x.FirstName).HasMaxLength(100).IsRequired();
        e.Property(x => x.LastName).HasMaxLength(100).IsRequired();
        e.Property(x => x.Location).HasMaxLength(200);
        e.Property(x => x.ResumeFileName).HasMaxLength(200);
        e.HasOne<User>().WithOne().HasForeignKey<Signup>(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}

/// <summary>
/// How many free tries started from one network address on one day. The address itself is not kept: only a
/// hash of it together with the day, which is enough to count and is different every day.
/// </summary>
public sealed class GuestVisit
{
    public string AddressKey { get; set; } = "";
    public DateOnly Day { get; set; }
    public int Count { get; set; }
    /// <summary>When the latest of them started, so that "one a day" means 24 hours and not "until midnight".</summary>
    public DateTime LastAt { get; set; }
}

internal sealed class GuestVisitConfiguration : IEntityTypeConfiguration<GuestVisit>
{
    public void Configure(EntityTypeBuilder<GuestVisit> e)
    {
        e.HasKey(x => new { x.AddressKey, x.Day });
        e.Property(x => x.AddressKey).HasMaxLength(64);
    }
}

internal sealed class AccountTokenConfiguration : IEntityTypeConfiguration<AccountToken>
{
    public void Configure(EntityTypeBuilder<AccountToken> e)
    {
        e.Property(x => x.Id).ValueGeneratedNever();
        e.Property(x => x.Purpose).HasMaxLength(20).IsRequired();
        e.Property(x => x.TokenHash).HasMaxLength(64).IsRequired();
        e.HasIndex(x => x.TokenHash).IsUnique();
        e.HasIndex(x => new { x.UserId, x.Purpose });
        e.HasOne<User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}

internal sealed class UserConfiguration : IEntityTypeConfiguration<User>
{
    public void Configure(EntityTypeBuilder<User> e)
    {
        e.Property(x => x.Id).ValueGeneratedNever();
        e.Property(x => x.Email).HasMaxLength(320).IsRequired();
        e.Property(x => x.AuthProviderId).HasMaxLength(200).IsRequired();
        e.Property(x => x.PasswordHash).HasMaxLength(300);
        e.Property(x => x.SecurityStamp).HasMaxLength(64).IsRequired().HasDefaultValue("");
        e.HasIndex(x => x.Email).IsUnique();
        e.HasIndex(x => x.AuthProviderId).IsUnique();
    }
}
