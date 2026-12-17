using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.Modules.Jobs.Managers;

/// <summary>Finds the job email a position was made from, through the owner only.</summary>
internal static class PositionSourceEmail
{
    public static async Task<PositionSourceEmailDto?> LoadAsync(ICareerStudioDb db, Guid userId, Guid positionId, CancellationToken ct)
    {
        var lead = await db.Set<Inbox.DataObjects.JobLead>().AsNoTracking().Where(l => l.UserId == userId && l.PositionId == positionId)
            .OrderByDescending(l => l.ReceivedAt).FirstOrDefaultAsync(ct);
        return lead is null ? null : new PositionSourceEmailDto(lead.Id, lead.FromName, lead.FromAddress, lead.ReplyTo, lead.Subject,
            DateTime.SpecifyKind(lead.ReceivedAt, DateTimeKind.Utc), lead.Description, lead.DraftId is not null,
            lead.PreparedAt is { } at ? DateTime.SpecifyKind(at, DateTimeKind.Utc) : null);
    }
}
