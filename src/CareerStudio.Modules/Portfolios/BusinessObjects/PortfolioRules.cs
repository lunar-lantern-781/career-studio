using System.Text.RegularExpressions;
using CareerStudio.Modules.Portfolios.DataObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;

namespace CareerStudio.Modules.Portfolios.BusinessObjects;

/// <summary>
/// What a portfolio may hold, and how it is made from a resume. A portfolio is the one thing in the application
/// that strangers can read, so everything is cleaned to plain text and cut to size here, links are kept only if
/// they are ordinary web addresses, and what a resume carries that should not be public (phone number, email
/// address unless asked for) is left out when one is made.
/// </summary>
public static partial class PortfolioRules
{
    public const int MinSlug = 3;
    public const int MaxSlug = 40;
    public const int MaxName = 100;
    public const int MaxHeadline = 160;
    public const int MaxLocation = 100;
    public const int MaxAbout = 1500;
    public const int MaxEmail = 254;
    public const int MaxLinks = 6;
    public const int MaxLabel = 40;
    public const int MaxUrl = 300;
    public const int MaxSkills = 40;
    public const int MaxSkill = 50;
    public const int MaxProjects = 12;
    public const int MaxExperience = 12;
    public const int MaxEducation = 6;
    public const int MaxTitle = 120;
    public const int MaxPeriod = 60;
    public const int MaxSummary = 600;
    public const int MaxPoints = 6;
    public const int MaxPoint = 300;
    public const int MaxTechnologies = 10;

    public static readonly IReadOnlyList<string> Designs = ["classic", "modern", "minimal", "interactive"];
    public const string DefaultDesign = "modern";

    /// <summary>Names an address may not have: parts of the application's own addresses, and words that would mislead.</summary>
    private static readonly HashSet<string> Reserved = new(StringComparer.Ordinal)
    {
        "admin", "api", "app", "about", "account", "career-studio", "careerstudio", "contact", "help", "home", "jobs", "learn", "login", "new",
        "owner", "portfolio", "privacy", "profile", "resumes", "root", "settings", "signin", "signup", "support", "terms", "www",
    };

    [GeneratedRegex("^[a-z0-9]+(?:-[a-z0-9]+)*$")]
    private static partial Regex SlugPattern();

    /// <summary>What is wrong with an address name, or null when it may be used.</summary>
    public static string? SlugProblem(string? slug)
    {
        var s = (slug ?? "").Trim();
        if (s.Length < MinSlug || s.Length > MaxSlug) return $"Use {MinSlug} to {MaxSlug} characters.";
        if (!SlugPattern().IsMatch(s)) return "Use small letters, digits and hyphens only, with no hyphen at the start or end.";
        if (Reserved.Contains(s)) return "That name is not available. Choose another.";
        return null;
    }

    /// <summary>An address name made from a person's name: "Avery O'Example-Ünal" becomes "avery-o-example-unal". Empty when nothing usable is left.</summary>
    public static string SlugFrom(string? name)
    {
        var plain = (name ?? "").Normalize(System.Text.NormalizationForm.FormD);
        var sb = new System.Text.StringBuilder();
        foreach (var ch in plain)
        {
            if (System.Globalization.CharUnicodeInfo.GetUnicodeCategory(ch) == System.Globalization.UnicodeCategory.NonSpacingMark) continue;
            if (ch is >= 'a' and <= 'z' or >= '0' and <= '9') sb.Append(ch);
            else if (ch is >= 'A' and <= 'Z') sb.Append(char.ToLowerInvariant(ch));
            else if (sb.Length > 0 && sb[^1] != '-') sb.Append('-');
        }
        var slug = sb.ToString().Trim('-');
        if (slug.Length > MaxSlug) slug = slug[..MaxSlug].Trim('-');
        return slug.Length >= MinSlug && !Reserved.Contains(slug) ? slug : "";
    }

    /// <summary>Only an ordinary web address may be a link; anything else (javascript:, data:, a bare word) becomes nothing.</summary>
    public static string WebAddress(string? value)
    {
        var text = (value ?? "").Trim();
        if (text.Length == 0 || text.Length > MaxUrl) return "";
        // What people type: "github.com/avery" is meant as a web address.
        if (!text.Contains("://", StringComparison.Ordinal) && text.Contains('.') && !text.Contains(' ') && !text.Contains(':')) text = "https://" + text;
        return Uri.TryCreate(text, UriKind.Absolute, out var uri) && uri.Scheme is "https" or "http" && uri.Host.Contains('.') && uri.AbsoluteUri.Length <= MaxUrl ? uri.AbsoluteUri : "";
    }

    private static string Line(string? value, int max)
    {
        var text = TextSanitizer.SingleLine(value);
        return text.Length <= max ? text : text[..max].TrimEnd();
    }

    private static string Block(string? value, int max)
    {
        var text = TextSanitizer.MultiLine(value).Trim();
        return text.Length <= max ? text : text[..max].TrimEnd();
    }

    /// <summary>
    /// The content as it may be stored and shown: every text cleaned and cut, empty items dropped, lists cut to
    /// their limits, links reduced to web addresses. Returns the problems that should be told to the person
    /// (a link that is not a web address, an email address that is not one) keyed by where they are.
    /// </summary>
    public static (PortfolioContent Content, Dictionary<string, string[]> Errors) Clean(PortfolioContent? given)
    {
        given ??= new PortfolioContent();
        var errors = new Dictionary<string, string[]>();

        var email = Line(given.Email, MaxEmail);
        if (email.Length > 0 && Identity.BusinessObjects.AccountRules.EmailProblem(email.ToLowerInvariant()) is not null)
        {
            errors["content.email"] = ["Enter an email address, or leave this empty."];
            email = ""; // what is not an address is never kept, and so never shown
        }
        else if (given.ShowEmail && email.Length == 0) errors["content.email"] = ["Enter the email address to show, or switch \"Show my email address\" off."];

        var links = new List<PortfolioLink>();
        foreach (var (link, index) in (given.Links ?? []).Where(l => l is not null).Take(MaxLinks * 2).Select((l, i) => (l, i)))
        {
            var (label, raw) = (Line(link.Label, MaxLabel), (link.Url ?? "").Trim());
            if (label.Length == 0 && raw.Length == 0) continue;
            var url = WebAddress(raw);
            if (url.Length == 0) { errors[$"content.links[{index}].url"] = ["Enter a web address, such as https://github.com/your-name."]; continue; }
            if (links.Count < MaxLinks) links.Add(new PortfolioLink(label.Length > 0 ? label : new Uri(url).Host, url));
        }

        var projects = new List<PortfolioProject>();
        foreach (var (p, index) in (given.Projects ?? []).Where(p => p is not null).Take(MaxProjects * 2).Select((p, i) => (p, i)))
        {
            var name = Line(p.Name, MaxTitle);
            var description = Block(p.Description, MaxSummary);
            var raw = (p.Url ?? "").Trim();
            var url = WebAddress(raw);
            if (raw.Length > 0 && url.Length == 0) errors[$"content.projects[{index}].url"] = ["Enter a web address, or leave this empty."];
            if (name.Length == 0 && description.Length == 0) continue;
            if (projects.Count < MaxProjects) projects.Add(new PortfolioProject(name, description, url, Items(p.Technologies, MaxTechnologies, MaxSkill), p.Shown));
        }

        var experience = (given.Experience ?? []).Where(x => x is not null)
            .Select(x => new PortfolioExperience(Line(x.Title, MaxTitle), Line(x.Organisation, MaxTitle), Line(x.Period, MaxPeriod), Block(x.Summary, MaxSummary), Items(x.Points, MaxPoints, MaxPoint), x.Shown))
            .Where(x => x.Title.Length > 0 || x.Organisation.Length > 0).Take(MaxExperience).ToList();

        var education = (given.Education ?? []).Where(x => x is not null)
            .Select(x => new PortfolioEducation(Line(x.Qualification, MaxTitle), Line(x.Institution, MaxTitle), Line(x.Period, MaxPeriod), x.Shown))
            .Where(x => x.Qualification.Length > 0 || x.Institution.Length > 0).Take(MaxEducation).ToList();

        var content = new PortfolioContent
        {
            Name = Line(given.Name, MaxName), Headline = Line(given.Headline, MaxHeadline), Location = Line(given.Location, MaxLocation),
            About = Block(given.About, MaxAbout), Email = email, ShowEmail = given.ShowEmail && email.Length > 0,
            Links = links, Skills = Items(given.Skills, MaxSkills, MaxSkill), Projects = projects, Experience = experience, Education = education,
        };
        if (content.Name.Length == 0) errors["content.name"] = ["Enter the name to show on the page."];
        return (content, errors);
    }

    private static List<string> Items(IEnumerable<string?>? items, int max, int maxLength) =>
        (items ?? []).Select(i => Line(i, maxLength)).Where(i => i.Length > 0).Distinct(StringComparer.OrdinalIgnoreCase).Take(max).ToList();

    /// <summary>
    /// What strangers are sent: only what the person chose to show. Hidden projects, positions and qualifications
    /// are left out, and the email address is there only when it is shown.
    /// </summary>
    public static PortfolioContent ForPublic(PortfolioContent content) => content with
    {
        Email = content.ShowEmail ? content.Email : "",
        Projects = content.Projects.Where(p => p.Shown).ToList(),
        Experience = content.Experience.Where(x => x.Shown).ToList(),
        Education = content.Education.Where(x => x.Shown).ToList(),
    };

    /// <summary>
    /// A first portfolio made from a resume and the profile's skills. The phone number is never taken. The email
    /// address is taken but not shown until the person says so. Dates become "2022 – Present" style periods.
    /// </summary>
    public static PortfolioContent FromResume(ResumeContent? resume, string? headline, IReadOnlyList<string> profileSkills)
    {
        resume ??= new ResumeContent();
        IEnumerable<ResumeEntry> Entries(string type) => resume.Sections.Where(s => s.Visible && s.Type == type).SelectMany(s => s.Entries).Where(e => !e.IsBlank());
        static string Year(string month) => month.Length >= 4 ? month[..4] : "";
        static string Period(ResumeEntry e)
        {
            var (start, end) = (Year(e.Field(SectionTypes.Fields.Start)), e.Field(SectionTypes.Fields.Current) == "true" ? "Present" : Year(e.Field(SectionTypes.Fields.End)));
            return start.Length > 0 && end.Length > 0 ? $"{start} – {end}" : start.Length > 0 ? start : end;
        }

        var resumeSkills = Entries(SectionTypes.Skills).SelectMany(e => e.Bullets.Select(b => b.Text));
        var links = new List<PortfolioLink>();
        if (resume.Contact.Linkedin is { Length: > 0 } linkedin) links.Add(new PortfolioLink("LinkedIn", linkedin));
        if (resume.Contact.Portfolio is { Length: > 0 } site) links.Add(new PortfolioLink("Website", site));

        var given = new PortfolioContent
        {
            Name = resume.Contact.FullName,
            Headline = headline ?? "",
            Location = resume.Contact.Location,
            About = Entries(SectionTypes.Summary).Select(e => e.Field(SectionTypes.Fields.Text)).FirstOrDefault(t => t.Length > 0) ?? "",
            Email = resume.Contact.Email,
            ShowEmail = false,
            Links = links,
            // The profile's order first (top strengths lead there), then anything only the resume lists.
            Skills = profileSkills.Concat(resumeSkills).ToList(),
            Projects = Entries(SectionTypes.Projects).Select(e => new PortfolioProject(
                e.Field(SectionTypes.Fields.Name), JoinText(e.Field(SectionTypes.Fields.Description), e.Bullets), "",
                e.Field(SectionTypes.Fields.Technologies).Split([',', ';', '|'], StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))).ToList(),
            Experience = Entries(SectionTypes.Experience).Select(e => new PortfolioExperience(
                e.Field(SectionTypes.Fields.Title),
                e.Field(SectionTypes.Fields.Client) is { Length: > 0 } client ? client : e.Field(SectionTypes.Fields.Employer),
                Period(e), "",
                e.Bullets.Select(b => b.Text).Where(t => !Jobs.BusinessObjects.TailoringRules.IsTechLine(t)).Take(3).ToList())).ToList(),
            Education = Entries(SectionTypes.Education).Select(e => new PortfolioEducation(
                JoinWith(", ", e.Field(SectionTypes.Fields.Degree), e.Field(SectionTypes.Fields.FieldOfStudy)), e.Field(SectionTypes.Fields.Institution),
                Year(e.Field(SectionTypes.Fields.Graduation)))).ToList(),
        };
        // Cleaning also drops what is not a web address and cuts everything to size; problems are not the person's doing here.
        var (content, _) = Clean(given with { Links = given.Links.Where(l => WebAddress(l.Url).Length > 0).ToList() });
        return content;
    }

    private static string JoinText(string description, List<ResumeBullet> bullets) =>
        description.Length > 0 ? description : string.Join(" ", bullets.Select(b => b.Text.Trim()).Where(t => t.Length > 0).Take(2));

    private static string JoinWith(string separator, params string[] parts) => string.Join(separator, parts.Where(p => p.Length > 0));
}
