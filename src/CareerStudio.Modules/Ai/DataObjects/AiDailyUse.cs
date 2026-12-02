using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Metadata.Builders;

namespace CareerStudio.Modules.Ai.DataObjects;

/// <summary>How many AI runs one account has made on one day (UTC). Holds no content, only the count.</summary>
public sealed class AiDailyUse
{
    public Guid UserId { get; set; }
    public DateOnly Day { get; set; }
    public int Runs { get; set; }
}

internal sealed class AiDailyUseConfiguration : IEntityTypeConfiguration<AiDailyUse>
{
    public void Configure(EntityTypeBuilder<AiDailyUse> e)
    {
        e.ToTable("AiDailyUse");
        e.HasKey(x => new { x.UserId, x.Day });
        e.HasIndex(x => x.Day);
        e.HasOne<Identity.DataObjects.User>().WithMany().HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}
