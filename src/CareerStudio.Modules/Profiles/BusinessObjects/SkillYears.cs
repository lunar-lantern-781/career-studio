using CareerStudio.Modules.Resumes.BusinessObjects;

namespace CareerStudio.Modules.Profiles.BusinessObjects;

/// <summary>Months of use for a skill, worked out from the dates of the jobs and projects that used it (ADR 0054). Pure.</summary>
public static class SkillYears
{
    /// <summary>One use of a skill. <c>End</c> is ignored when <c>Current</c>; a dated use with no end counts as its start month.</summary>
    public readonly record struct Use(YearMonth? Start, YearMonth? End, bool Current);

    /// <summary>
    /// Dated uses are merged where they overlap or touch (a month ends and the next begins) and the months counted once,
    /// inclusive of both ends: 2020-01 to 2020-12 is 12. Ongoing work counts to <paramref name="today"/>. Undated uses
    /// are counted apart, never guessed. Months is null when nothing is dated.
    /// </summary>
    public static (int? Months, int Undated) Compute(IEnumerable<Use> uses, YearMonth today)
    {
        var intervals = new List<(int Start, int End)>();
        var undated = 0;
        foreach (var use in uses)
        {
            if (use.Start is not { } start) { undated++; continue; }
            var end = use.Current ? today : use.End ?? start;
            if (end < start) end = start;
            intervals.Add((Index(start), Index(end)));
        }
        if (intervals.Count == 0) return (null, undated);

        intervals.Sort();
        var months = 0;
        var (curStart, curEnd) = intervals[0];
        foreach (var (s, e) in intervals.Skip(1))
        {
            if (s <= curEnd + 1) { curEnd = Math.Max(curEnd, e); continue; }
            months += curEnd - curStart + 1;
            (curStart, curEnd) = (s, e);
        }
        months += curEnd - curStart + 1;
        return (months, undated);
    }

    private static int Index(YearMonth m) => m.Year * 12 + m.Month - 1;
}
