using System.Linq.Expressions;
using CareerStudio.Modules.Jobs.DataObjects;
using Microsoft.Data.SqlTypes;
using Microsoft.EntityFrameworkCore;

namespace CareerStudio.Modules.Jobs.BusinessObjects;

/// <summary>A job's id and how far its meaning is from what was asked: 0 is the same, 1 is unrelated.</summary>
public sealed class MeaningScore
{
    public Guid JobId { get; set; }
    public double Distance { get; set; }
}

/// <summary>
/// How closeness in meaning is scored and chosen (ADR 0056), in one place for the search and for "jobs like this one".
/// A job has two lists of numbers, one for its title and one for its whole text. The title says what a job is, so it counts most;
/// the whole text breaks ties and finds a job whose title is odd. A job whose title numbers are not made yet is scored by its whole text alone.
/// </summary>
public static class JobMeaning
{
    /// <summary>The share of the title's distance in the score; the rest is the whole text's.</summary>
    public const double TitleWeight = 0.7;

    /// <summary>The score from the two distances: what the database computes in <see cref="Scored"/>, written once more for tests and tools.</summary>
    public static double Combine(double title, double whole) => TitleWeight * title + (1 - TitleWeight) * whole;

    /// <summary>
    /// The score of each job's numbers against what was asked. With only a title (a kept job added from an email or typed: its text is
    /// never sent) only the title numbers are compared. Exact cosine distance in the database; no index.
    /// </summary>
    public static Expression<Func<JobEmbedding, MeaningScore>> Scored(SqlVector<float>? title, SqlVector<float>? whole)
    {
        if (title is not null && whole is not null)
        {
            SqlVector<float> t = title!.Value, w = whole!.Value;
            return e => new MeaningScore
            {
                JobId = e.JobId,
                Distance = e.TitleVector == null
                    ? EF.Functions.VectorDistance("cosine", e.Vector, w)
                    : TitleWeight * EF.Functions.VectorDistance("cosine", e.TitleVector!.Value, t) + (1 - TitleWeight) * EF.Functions.VectorDistance("cosine", e.Vector, w),
            };
        }
        if (title is not null)
        {
            SqlVector<float> t = title!.Value;
            return e => new MeaningScore { JobId = e.JobId, Distance = e.TitleVector == null ? 2 : EF.Functions.VectorDistance("cosine", e.TitleVector!.Value, t) };
        }
        SqlVector<float> only = whole!.Value;
        return e => new MeaningScore { JobId = e.JobId, Distance = EF.Functions.VectorDistance("cosine", e.Vector, only) };
    }

    /// <summary>
    /// How many jobs found only by meaning may be added, given how many the words found: where the words found little, meaning helps;
    /// where they found plenty, meaning only crowds out exact jobs.
    /// </summary>
    public static int Allowed(int exact, int most) => exact switch
    {
        <= 0 => most,
        <= 9 => Math.Min(most, 4),
        <= 29 => Math.Min(most, 2),
        _ => 0,
    };

    /// <summary>The best candidates, nearest first: within the limit, and within a band of the best one (a job much farther than the best is not like it).</summary>
    public static List<T> Choose<T>(IEnumerable<T> nearestFirst, Func<T, double> distance, double limit, double band, int most)
    {
        var all = nearestFirst.ToList();
        if (all.Count == 0 || most <= 0) return [];
        var best = distance(all[0]);
        return all.Where(c => distance(c) <= limit && distance(c) <= best + band).Take(most).ToList();
    }

    /// <summary>
    /// As <see cref="Choose"/>, and when that leaves nothing and the page would otherwise be empty, the closest few within a little
    /// farther: a near miss helps more than an empty page.
    /// </summary>
    public static List<T> ChooseOrClosest<T>(IReadOnlyList<T> nearestFirst, Func<T, double> distance, double limit, double band, int most, bool pageIsEmpty, double fallbackLimit, int fallbackMost)
    {
        var picked = Choose(nearestFirst, distance, limit, band, most);
        return picked.Count > 0 || !pageIsEmpty ? picked : Choose(nearestFirst, distance, fallbackLimit, fallbackLimit, Math.Min(most, fallbackMost));
    }
}
