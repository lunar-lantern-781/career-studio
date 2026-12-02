using CareerStudio.Modules.Exports.Managers;
using CareerStudio.Modules.Shared.Persistence;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.Modules.Jobs.Managers;

/// <summary>Tells the download how many pages a tailored resume was made for.</summary>
public sealed class TailoringPageTargets(ICareerStudioDb db) : IPageTargets
{
    public Task<int?> ForResumeAsync(Guid resumeId, CancellationToken ct) =>
        db.PositionTailorings.AsNoTracking().Where(t => t.ResultResumeId == resumeId).Select(t => t.PageTarget).FirstOrDefaultAsync(ct);
}
