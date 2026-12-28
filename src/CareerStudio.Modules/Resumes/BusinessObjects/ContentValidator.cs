using System.Text.RegularExpressions;
using CareerStudio.Modules.Shared;

namespace CareerStudio.Modules.Resumes.BusinessObjects;

/// <summary>
/// Structural validation of a normalised content document. A failure here means the document
/// cannot be stored (HTTP 422). Incomplete-but-well-formed drafts always pass; content quality
/// is reported separately by <see cref="ContentIssueAnalyzer"/>.
/// </summary>
public static partial class ContentValidator
{
    [GeneratedRegex("^[A-Za-z0-9_-]{1,64}$")]
    private static partial Regex IdPattern();

    public static bool IsValidId(string? id) => id is not null && IdPattern().IsMatch(id);

    public static ValidationErrors Validate(ResumeContent content)
    {
        var errors = new ValidationErrors();

        if (content.SchemaVersion != ResumeContent.CurrentSchemaVersion)
            errors.Add("content.schemaVersion", $"Unsupported schema version {content.SchemaVersion}.");

        CheckLength(errors, "content.contact.fullName", content.Contact.FullName, ContentLimits.MaxFieldLength);
        CheckLength(errors, "content.contact.email", content.Contact.Email, ContentLimits.MaxFieldLength);
        CheckLength(errors, "content.contact.phone", content.Contact.Phone, ContentLimits.MaxFieldLength);
        CheckLength(errors, "content.contact.location", content.Contact.Location, ContentLimits.MaxFieldLength);
        CheckLength(errors, "content.contact.linkedin", content.Contact.Linkedin, ContentLimits.MaxFieldLength);
        CheckLength(errors, "content.contact.portfolio", content.Contact.Portfolio, ContentLimits.MaxFieldLength);

        if (content.Sections.Count > ContentLimits.MaxSections)
            errors.Add("content.sections", $"A resume can have at most {ContentLimits.MaxSections} sections.");

        var sectionIds = new HashSet<string>(StringComparer.Ordinal);
        var entryIds = new HashSet<string>(StringComparer.Ordinal);
        var bulletIds = new HashSet<string>(StringComparer.Ordinal);
        var singleInstanceTypes = new HashSet<string>(StringComparer.Ordinal);

        for (var si = 0; si < content.Sections.Count; si++)
        {
            var section = content.Sections[si];
            var sp = $"content.sections[{si}]";

            if (!IsValidId(section.Id)) errors.Add($"{sp}.id", "Section ID is missing or malformed.");
            else if (!sectionIds.Add(section.Id)) errors.Add($"{sp}.id", "Section ID is duplicated.");

            CheckLength(errors, $"{sp}.title", section.Title, ContentLimits.MaxTitleLength);

            if (!SectionTypes.All.TryGetValue(section.Type, out var def))
            {
                errors.Add($"{sp}.type", "This resume could not be read as saved. Copy anything you typed, then reload the page and try again. If it still fails, restore an earlier version from Versions.");
                continue;
            }

            if (def.SingleInstance && !singleInstanceTypes.Add(def.Type))
                errors.Add($"{sp}.type", $"Only one '{def.Type}' section is allowed.");

            if (section.Entries.Count > ContentLimits.MaxEntriesPerSection)
                errors.Add($"{sp}.entries", $"A section can have at most {ContentLimits.MaxEntriesPerSection} entries.");
            if (def.SingleEntry && section.Entries.Count > 1)
                errors.Add($"{sp}.entries", $"A '{def.Type}' section has a single entry.");

            for (var ei = 0; ei < section.Entries.Count; ei++)
            {
                var entry = section.Entries[ei];
                var ep = $"{sp}.entries[{ei}]";

                if (!IsValidId(entry.Id)) errors.Add($"{ep}.id", "Entry ID is missing or malformed.");
                else if (!entryIds.Add(entry.Id)) errors.Add($"{ep}.id", "Entry ID is duplicated.");

                foreach (var (key, value) in entry.Fields)
                {
                    var fp = $"{ep}.fields.{Truncate(key)}";
                    if (!def.AllowedFields.Contains(key))
                    {
                        errors.Add(fp, $"Field is not valid for a '{def.Type}' section.");
                        continue;
                    }

                    if (SectionTypes.MonthFields.Contains(key))
                    {
                        if (!YearMonth.TryParse(value, out _))
                            errors.Add(fp, "Use a month like 2024-03.");
                    }
                    else if (key == SectionTypes.Fields.EmploymentEntryId)
                    {
                        if (!IsValidId(value)) errors.Add(fp, "Reference is malformed.");
                    }
                    else
                    {
                        var max = SectionTypes.MultilineFields.Contains(key)
                            ? ContentLimits.MaxMultilineLength
                            : ContentLimits.MaxFieldLength;
                        CheckLength(errors, fp, value, max);
                    }
                }

                if (!def.AllowsBullets && entry.Bullets.Count > 0)
                    errors.Add($"{ep}.bullets", $"A '{def.Type}' entry cannot have bullets.");
                if (entry.Bullets.Count > ContentLimits.MaxBulletsPerEntry)
                    errors.Add($"{ep}.bullets", $"An entry can have at most {ContentLimits.MaxBulletsPerEntry} bullets.");

                for (var bi = 0; bi < entry.Bullets.Count; bi++)
                {
                    var bullet = entry.Bullets[bi];
                    var bp = $"{ep}.bullets[{bi}]";
                    if (!IsValidId(bullet.Id)) errors.Add($"{bp}.id", "Bullet ID is missing or malformed.");
                    else if (!bulletIds.Add(bullet.Id)) errors.Add($"{bp}.id", "Bullet ID is duplicated.");
                    CheckLength(errors, $"{bp}.text", bullet.Text, ContentLimits.MaxBulletLength);
                }
            }
        }

        return errors;
    }

    internal static void CheckLength(ValidationErrors errors, string path, string value, int max)
    {
        if (value.Length > max) errors.Add(path, $"Must be {max} characters or fewer. It is now {value.Length}.");
    }

    private static string Truncate(string? value) =>
        value is null ? "" : value.Length <= 40 ? value : value[..40] + "…";
}
