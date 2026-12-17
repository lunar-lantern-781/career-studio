namespace CareerStudio.Modules.Profiles.BusinessObjects;

/// <summary>What kind of job a person is looking for (Sprint 03, story 7). "All" is no preference.</summary>
public static class JobTypes
{
    public const string All = "all";
    public const string FullTime = "fulltime";
    public const string Contract = "contract";
    public const string PartTime = "parttime";
    public const string Internship = "internship";
    public static readonly IReadOnlyList<string> Choices = [All, FullTime, Contract, PartTime, Internship];

    /// <summary>The value of the listings service's <c>employment_types</c> parameter for a choice; null for all (the parameter is left out).</summary>
    public static string? ProviderValue(string? type) => type switch
    {
        FullTime => "FULLTIME", Contract => "CONTRACTOR", PartTime => "PARTTIME", Internship => "INTERN", _ => null,
    };

    /// <summary>
    /// Which choice a listing's own words about its type fall under, or null when it states none or something else (temporary,
    /// per diem): such a listing shows under All only.
    /// </summary>
    public static string? Of(string? employmentType)
    {
        var t = (employmentType ?? "").ToLowerInvariant();
        if (t.Length == 0) return null;
        if (t.Contains("intern")) return Internship;
        if (t.Contains("contract") || t.Contains("freelance")) return Contract;
        if (t.Contains("part")) return PartTime;
        if (t.Contains("full") || t.Contains("permanent") || t.Contains("regular")) return FullTime;
        return null;
    }
}
