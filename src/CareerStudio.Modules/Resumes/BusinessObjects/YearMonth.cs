using System.Globalization;

namespace CareerStudio.Modules.Resumes.BusinessObjects;

/// <summary>Month-precision date (stored as YYYY-MM; days are never invented — spec p.5).</summary>
public readonly record struct YearMonth(int Year, int Month) : IComparable<YearMonth>
{
    public const int MinYear = 1900;
    public const int MaxYear = 2100;

    public static bool TryParse(string? value, out YearMonth result)
    {
        result = default;
        if (value is not { Length: 7 } || value[4] != '-') return false;
        if (!int.TryParse(value.AsSpan(0, 4), NumberStyles.None, CultureInfo.InvariantCulture, out var year)) return false;
        if (!int.TryParse(value.AsSpan(5, 2), NumberStyles.None, CultureInfo.InvariantCulture, out var month)) return false;
        if (year is < MinYear or > MaxYear || month is < 1 or > 12) return false;
        result = new YearMonth(year, month);
        return true;
    }

    public int CompareTo(YearMonth other) => (Year * 12 + Month).CompareTo(other.Year * 12 + other.Month);

    public static bool operator <(YearMonth a, YearMonth b) => a.CompareTo(b) < 0;
    public static bool operator >(YearMonth a, YearMonth b) => a.CompareTo(b) > 0;
    public static bool operator <=(YearMonth a, YearMonth b) => a.CompareTo(b) <= 0;
    public static bool operator >=(YearMonth a, YearMonth b) => a.CompareTo(b) >= 0;

    public override string ToString() => $"{Year:D4}-{Month:D2}";

    /// <summary>Display form used in rendered documents, e.g. "Mar 2024".</summary>
    public string ToDisplay() =>
        CultureInfo.InvariantCulture.DateTimeFormat.GetAbbreviatedMonthName(Month) + " " + Year.ToString(CultureInfo.InvariantCulture);

    /// <summary>Formats a stored YYYY-MM value for display; returns "" for empty or invalid input.</summary>
    public static string Display(string? stored) => TryParse(stored, out var ym) ? ym.ToDisplay() : "";
}
