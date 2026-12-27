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
        if (lead is null) return null;
        // After a reply was sent from the app the draft is no longer "waiting", but it is still in Gmail: the app never deletes it.
        var sent = lead.DraftId is not null && await db.Set<Inbox.DataObjects.ReplySend>().AsNoTracking().AnyAsync(s => s.UserId == userId && s.LeadId == lead.Id && s.Status == Inbox.DataObjects.SendStatus.Sent, ct);
        return new PositionSourceEmailDto(lead.Id, lead.FromName, lead.FromAddress, Inbox.BusinessObjects.DraftMime.Address(lead.ReplyTo), lead.Subject,
            DateTime.SpecifyKind(lead.ReceivedAt, DateTimeKind.Utc), lead.Description, lead.DraftId is not null && !sent,
            lead.PreparedAt is { } at ? DateTime.SpecifyKind(at, DateTimeKind.Utc) : null) { DraftMayRemain = sent };
    }

    private static readonly System.Text.Json.JsonSerializerOptions Json = new(System.Text.Json.JsonSerializerDefaults.Web);

    /// <summary>When the stored reply was written: its version. Null when there is no reply.</summary>
    public static DateTime? VersionOf(string? replyJson)
    {
        if (replyJson is null) return null;
        try
        {
            using var doc = System.Text.Json.JsonDocument.Parse(replyJson);
            return doc.RootElement.TryGetProperty("createdAt", out var at) && at.TryGetDateTime(out var when) ? when : null;
        }
        catch (System.Text.Json.JsonException) { return null; }
    }

    /// <summary>
    /// What was sent from the app for this position, through the owner only: the send of the CURRENT version of the reply (null for a newly
    /// written one) and a short history of earlier versions that were sent, newest first.
    /// </summary>
    public static async Task<(Inbox.DataObjects.ReplySentDto? Current, IReadOnlyList<Inbox.DataObjects.ReplySentDto> Earlier)> SentAsync(
        ICareerStudioDb db, Guid userId, Guid positionId, DateTime? currentVersion, CancellationToken ct)
    {
        var sent = await db.Set<Inbox.DataObjects.ReplySend>().AsNoTracking()
            .Where(s => s.UserId == userId && s.PositionId == positionId && s.Status == Inbox.DataObjects.SendStatus.Sent && !s.Anonymised)
            .OrderByDescending(s => s.CompletedAt ?? s.CreatedAt)
            .Select(s => new { s.ReplyVersion, At = s.CompletedAt ?? s.CreatedAt, s.ToAddress, s.AttachmentName, s.ConfirmedByPerson }).Take(6).ToListAsync(ct);
        Inbox.DataObjects.ReplySentDto Dto(DateTime at, string to, string name, bool byPerson) => new(DateTime.SpecifyKind(at, DateTimeKind.Utc), to, name) { ConfirmedByPerson = byPerson };
        var current = sent.FirstOrDefault(s => currentVersion is { } v && s.ReplyVersion == v);
        var earlier = sent.Where(s => !ReferenceEquals(s, current)).Take(5).Select(s => Dto(s.At, s.ToAddress, s.AttachmentName, s.ConfirmedByPerson)).ToList();
        return (current is null ? null : Dto(current.At, current.ToAddress, current.AttachmentName, current.ConfirmedByPerson), earlier);
    }
}
