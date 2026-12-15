using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;
using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Network.DataObjects;

namespace CareerStudio.Modules.Network.BusinessObjects;

/// <summary>A contact as a posting publishes it, before it is kept.</summary>
public sealed record PublishedContact(string? Name, string? Title, string Kind, string? Email);

/// <summary>
/// Finding the contacts an employer published on a job (ADR 0051), by rule and never by guess: the person a
/// system names as having posted the job, a line that names the recruiter or hiring manager ("Recruiter: Dana
/// Lee"), and an email address written out in the posting. No address is made up from a name, and nothing that is
/// not written on the posting is added to it.
/// </summary>
public static partial class ContactRules
{
    [GeneratedRegex(@"\b[A-Z0-9._%+-]{1,64}@[A-Z0-9.-]{1,180}\.[A-Z]{2,24}\b", RegexOptions.IgnoreCase)]
    private static partial Regex EmailAddress();

    [GeneratedRegex(@"(?im)^[\s\-*•]*(?<role>recruiter|recruiting contact|talent acquisition(?: partner| specialist)?|technical recruiter|sourcer|hiring manager|point of contact)\s*[:\-–]\s*(?<name>[A-Z][a-zA-Z'’\-]+(?:\s+[A-Z]\.?)?(?:\s+[A-Z][a-zA-Z'’\-]+){1,2})\s*$")]
    private static partial Regex NamedLine();

    [GeneratedRegex(@"\s*\([^)]*\)\s*$")]
    private static partial Regex TrailingCode();

    /// <summary>Mailboxes that are a team's, not a person's: shown as the recruiting team.</summary>
    private static readonly string[] TeamWords = ["jobs", "careers", "career", "recruiting", "recruitment", "recruit", "talent", "hiring", "hr", "apply", "applications", "people", "ta", "staffing", "employment"];

    /// <summary>Addresses that are never a contact: no reply, and the system's own.</summary>
    private static readonly string[] NotContacts = ["noreply", "no-reply", "donotreply", "do-not-reply", "privacy", "accommodation", "accommodations", "accessibility", "legal", "abuse", "security", "example"];

    /// <summary>Everything a posting publishes about whom to contact. <paramref name="creator"/> is the name the hiring system gives for who posted it.</summary>
    public static IReadOnlyList<PublishedContact> FromPosting(string? description, string? creator)
    {
        var found = new List<PublishedContact>();
        if (PersonName(creator) is { } posted) found.Add(new PublishedContact(posted, "Posted this job", ContactKinds.JobContact, null));
        var text = description ?? "";
        foreach (Match m in NamedLine().Matches(text))
        {
            var role = m.Groups["role"].Value.ToLowerInvariant();
            if (PersonName(m.Groups["name"].Value) is not { } name) continue;
            var kind = role.Contains("hiring manager") ? ContactKinds.HiringManager : ContactKinds.JobContact;
            found.Add(new PublishedContact(name, role.Contains("hiring manager") ? "Hiring manager" : "Recruiter", kind, null));
        }
        foreach (Match m in EmailAddress().Matches(text))
        {
            var address = m.Value.Trim('.').ToLowerInvariant();
            var local = address.Split('@')[0];
            if (NotContacts.Any(n => local.Contains(n, StringComparison.Ordinal)) || address.EndsWith(".png") || address.EndsWith(".jpg")) continue;
            var team = TeamWords.Any(w => local == w || local.StartsWith(w + ".", StringComparison.Ordinal) || local.StartsWith(w + "-", StringComparison.Ordinal) || local.StartsWith(w + "_", StringComparison.Ordinal) || local.EndsWith(w, StringComparison.Ordinal));
            found.Add(new PublishedContact(null, team ? "Recruiting team" : null, team ? ContactKinds.CompanyRecruiter : ContactKinds.JobContact, address));
        }
        return found.DistinctBy(c => $"{JobKeys.Plain(c.Name)}|{c.Email}").Take(5).ToList();
    }

    /// <summary>A person's name as a system gives it, without a department code after it ("Paige Pendleton (LctP/HRL)"); null when it is not two or more words of letters.</summary>
    public static string? PersonName(string? value)
    {
        if (string.IsNullOrWhiteSpace(value)) return null;
        var name = TrailingCode().Replace(value.Trim(), "").Trim();
        name = string.Join(' ', name.Split(' ', StringSplitOptions.RemoveEmptyEntries));
        var words = name.Split(' ');
        if (words.Length is < 2 or > 4 || name.Length > NetworkLimits.Name) return null;
        if (!words.All(w => w.Length > 0 && char.IsLetter(w[0]) && w.All(c => char.IsLetter(c) || c is '\'' or '’' or '-' or '.'))) return null;
        // A name in capitals is written as a name.
        return name.All(c => !char.IsLower(c)) ? string.Join(' ', words.Select(w => char.ToUpperInvariant(w[0]) + w[1..].ToLowerInvariant())) : name;
    }

    /// <summary>One contact at one employer, however often it is published: the employer, the name and the address, written plainly.</summary>
    public static string Key(string company, string? name, string? email) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes($"{JobKeys.Company(company)}|{JobKeys.Plain(name)}|{email?.Trim().ToLowerInvariant()}")))[..32];

    /// <summary>
    /// A LinkedIn people search for the employer and role. Only a link the person opens themselves: Career Studio
    /// does not read LinkedIn, sign in to it or send anything through it.
    /// </summary>
    public static string LinkedInSearch(string? company, string? role, string? place, string who = "recruiter")
    {
        var words = string.Join(' ', new[] { who, role, company, FirstPart(place) }.Where(w => !string.IsNullOrWhiteSpace(w)).Select(w => w!.Trim()));
        return "https://www.linkedin.com/search/results/people/?keywords=" + Uri.EscapeDataString(words);
    }

    private static string? FirstPart(string? place) => place?.Split(',')[0].Trim() is { Length: > 0 } p && !p.Contains("remote", StringComparison.OrdinalIgnoreCase) ? p : null;

    /// <summary>An email address of the ordinary shape, or null.</summary>
    public static string? CleanEmail(string? value)
    {
        var text = value?.Trim().ToLowerInvariant();
        return !string.IsNullOrEmpty(text) && text.Length <= NetworkLimits.Email && EmailAddress().Match(text) is { Success: true } m && m.Value.Length == text.Length ? text : null;
    }

    /// <summary>A profile address: https only, so a link can never run anything.</summary>
    public static string? CleanUrl(string? value) =>
        Uri.TryCreate(value?.Trim(), UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps && !string.IsNullOrEmpty(uri.Host) && uri.AbsoluteUri.Length <= NetworkLimits.Url ? uri.AbsoluteUri : null;
}
