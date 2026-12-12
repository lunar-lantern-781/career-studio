using CareerStudio.Modules.Jobs.ExternalServices;

namespace CareerStudio.Modules.Jobs.BusinessObjects;

/// <summary>
/// Sorts a job listing into the groups the Find jobs page shows as tabs: the job boards it was found on, and
/// what kind of employer posted it. A listing can be in several (it is often on more than one board). This is
/// worked out from the listing's own words (where it was found, who posted it), so it is a best guess: a
/// staffing firm not in the list below is not recognised as one.
/// </summary>
public static class JobCategories
{
    public const string LinkedIn = "linkedin";
    public const string Indeed = "indeed";
    public const string Dice = "dice";
    public const string Monster = "monster";
    /// <summary>Read from the employer's own job board, not found by a listings service (ADR 0048).</summary>
    public const string Employer = "employer";
    /// <summary>Staffing firms and prime vendors, which fill positions at their clients.</summary>
    public const string Vendor = "vendor";
    /// <summary>State, city, county and other public bodies.</summary>
    public const string Government = "government";
    /// <summary>A full-time job posted by the employer itself: not a vendor, not a public body.</summary>
    public const string Direct = "direct";

    private static readonly (string Category, string Word)[] Boards =
        [(LinkedIn, "linkedin"), (Indeed, "indeed"), (Dice, "dice"), (Monster, "monster")];

    /// <summary>Staffing firms and prime vendors by name, as they write it or commonly shorten it.</summary>
    private static readonly string[] Vendors =
    [
        "insight global", "teksystems", "tek systems", "kforce", "robert half", "randstad", "apex systems", "collabera", "judge group",
        "beacon hill", "aerotek", "akkodis", "modis", "experis", "manpower", "adecco", "kelly services", "kelly science", "hays",
        "mastech", "motion recruitment", "jobot", "cybercoders", "dexian", "signature consultants", "eliassen", "brooksource", "vaco",
        "aston carter", "harvey nash", "nesco resource", "yoh", "artech", "diverse lynx", "pyramid consulting", "compunnel", "us tech solutions",
        "tata consultancy", "infosys", "wipro", "hcl", "cognizant", "capgemini", "mindtree", "ltimindtree", "tech mahindra", "virtusa",
        "genesis10", "the planet group", "medix", "system one", "lancesoft", "idr", "matlen silver", "strategic staffing", "tanisha systems",
        "v-soft", "vsoft", "radiant", "sogeti", "ntt data", "cgi", "accenture federal", "visionaire partners", "prestige staffing", "kyyba",
    ];

    /// <summary>Words in an employer's name that mark a staffing or recruiting firm, whoever it is.</summary>
    private static readonly string[] VendorWords = ["staffing", "recruiting", "recruitment", "recruiters", "talent solutions", "workforce solutions", "resourcing"];

    private static readonly string[] GovernmentStarts = ["state of ", "commonwealth of ", "city of ", "county of ", "town of ", "village of ", "university of "];
    private static readonly string[] GovernmentWords = [" county", "department of ", "dept of ", "dept. of ", " state government", "public schools", "school district", " authority", "state university", "judicial", "legislature"];
    private static readonly string[] GovernmentSites = ["governmentjobs", "usajobs", "calcareers", "statejobs", ".gov"];

    public static IReadOnlyList<string> For(JobListing job)
    {
        var categories = new List<string>();
        var sources = (job.Sources ?? []).Append(job.Source ?? "").Select(s => s.ToLowerInvariant()).ToList();
        foreach (var (category, word) in Boards)
            if (sources.Any(s => KeywordMatch.ContainsPhrase(s, word))) categories.Add(category);

        var employer = " " + (job.Company ?? "").ToLowerInvariant().Trim() + " ";
        var site = (job.ApplyUrl ?? "").ToLowerInvariant();
        var vendor = Vendors.Any(v => KeywordMatch.ContainsPhrase(employer, v)) || VendorWords.Any(w => KeywordMatch.ContainsPhrase(employer, w));
        var government = GovernmentStarts.Any(s => employer.TrimStart().StartsWith(s, StringComparison.Ordinal))
            || GovernmentWords.Any(w => employer.Contains(w, StringComparison.Ordinal))
            || GovernmentSites.Any(s => site.Contains(s, StringComparison.Ordinal) || sources.Any(o => o.Contains(s, StringComparison.Ordinal)));
        if (vendor) categories.Add(Vendor);
        else if (government) categories.Add(Government);
        else if (IsFullTime(job.EmploymentType)) categories.Add(Direct);
        return categories;
    }

    private static bool IsFullTime(string? type) =>
        type is not null && type.Replace("-", "").Replace("_", "").Replace(" ", "").Contains("fulltime", StringComparison.OrdinalIgnoreCase);
}
