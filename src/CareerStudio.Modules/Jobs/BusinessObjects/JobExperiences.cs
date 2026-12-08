using System.Text.Json;
using System.Text.RegularExpressions;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
using CareerStudio.Modules.Shared;

namespace CareerStudio.Modules.Jobs.BusinessObjects;

/// <summary>
/// A position the person adds for one job: their own facts (title, employer, dates), with optional notes on
/// what they did there. It appears only in the resume tailored for that job; the resume it is tailored from
/// is not changed. The application never invents one.
/// </summary>
/// <param name="Start">Year and month, "2022-03".</param>
/// <param name="End">Year and month, or null while <paramref name="Current"/>.</param>
/// <param name="Notes">The person's own words about the work, which the agent may turn into points. Never shown in the resume as written.</param>
/// <param name="Points">How many bullet points the person wants for it (see <see cref="JobExperiences.MinPoints"/> to <see cref="JobExperiences.MaxPoints"/>).</param>
public sealed record JobExperience(string Id, string Title, string Employer, string? Client, string? Location, string Start, string? End, bool Current, string? Notes, int Points = JobExperiences.DefaultPoints);

public sealed record JobExperienceInput(string? Title, string? Employer, string? Client, string? Location, string? Start, string? End, bool Current, string? Notes, int? Points = null);

/// <summary>What tailoring needs to know about a position the person added: their notes on it and how many points they want.</summary>
public sealed record AddedPosition(string Notes, int Points);

public static partial class JobExperiences
{
    public const int Max = 3;
    public const int MaxNotes = 1_000;
    public const int MaxText = 120;
    /// <summary>How many points an added position may be given. It starts with none, so it always gets at least the minimum.</summary>
    public const int MinPoints = 3, MaxPoints = 6, DefaultPoints = 4;

    /// <summary>The number of points wanted for a position, whatever was stored (older entries have none recorded).</summary>
    public static int PointsFor(JobExperience experience) => experience.Points is >= MinPoints and <= MaxPoints ? experience.Points : DefaultPoints;
    private static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web);

    public static IReadOnlyList<JobExperience> Read(string? json) =>
        string.IsNullOrEmpty(json) ? [] : JsonSerializer.Deserialize<List<JobExperience>>(json, Json) ?? [];

    public static string? Write(IReadOnlyList<JobExperience> experiences) => experiences.Count == 0 ? null : JsonSerializer.Serialize(experiences, Json);

    /// <summary>Cleans and checks what the person entered. Ids are given here, so the same list always yields the same entries.</summary>
    public static IReadOnlyList<JobExperience> Validate(IReadOnlyList<JobExperienceInput?>? inputs)
    {
        var errors = new ValidationErrors();
        var result = new List<JobExperience>();
        var list = inputs ?? [];
        if (list.Count > Max) errors.Add("experiences", $"Add at most {Max} positions.");
        for (var i = 0; i < Math.Min(list.Count, Max); i++)
        {
            var path = $"experiences[{i}]";
            var input = list[i];
            if (input is null) { errors.Add(path, "Fill in the position."); continue; }
            string? Line(string? value, string field, bool required, string label)
            {
                var clean = ProfileRules.CleanLine(value);
                if (clean is null) { if (required) errors.Add($"{path}.{field}", $"Enter the {label}."); return null; }
                if (clean.Length > MaxText) errors.Add($"{path}.{field}", $"Must be {MaxText} characters or fewer.");
                return clean;
            }
            var title = Line(input.Title, "title", true, "job title");
            var employer = Line(input.Employer, "employer", true, "employer");
            var client = Line(input.Client, "client", false, "client");
            var location = Line(input.Location, "location", false, "location");
            var start = input.Start?.Trim() ?? "";
            var end = input.Current ? null : input.End?.Trim();
            if (!Month().IsMatch(start)) errors.Add($"{path}.start", "Enter the month you started.");
            if (!input.Current && (end is null || !Month().IsMatch(end))) errors.Add($"{path}.end", "Enter the month you left, or say you work there now.");
            else if (end is not null && Month().IsMatch(start) && string.CompareOrdinal(end, start) < 0) errors.Add($"{path}.end", "The end cannot be before the start.");
            var notes = TextSanitizer.MultiLine(input.Notes);
            if (notes.Length > MaxNotes) errors.Add($"{path}.notes", $"Notes must be {MaxNotes:N0} characters or fewer.");
            if (input.Points is < MinPoints or > MaxPoints) errors.Add($"{path}.points", $"Choose {MinPoints} to {MaxPoints} points.");
            result.Add(new JobExperience($"ent_job_{i + 1}", title ?? "", employer ?? "", client, location, start, end, input.Current, notes.Length > 0 ? notes : null, input.Points ?? DefaultPoints));
        }
        if (!errors.IsValid) throw new ValidationFailedException(errors.ToDictionary());
        return result;
    }

    /// <summary>
    /// A copy of the resume with the added positions in its experience section, each placed by its dates among
    /// the positions already there (a current one first, then the most recent). Without an experience section
    /// one is added. The added entries have no bullet points: those are proposed and accepted like any others.
    /// </summary>
    public static ResumeContent AddTo(ResumeContent resume, IReadOnlyList<JobExperience> experiences)
    {
        if (experiences.Count == 0) return resume;
        var copy = ContentJson.DeserializeContent(ContentJson.Serialize(resume));
        var section = copy.Sections.FirstOrDefault(s => s.Type == SectionTypes.Experience);
        if (section is null)
        {
            section = ContentFactory.NewSection(SectionTypes.Experience);
            section.Entries.Clear();
            copy.Sections.Add(section);
        }
        section.Visible = true;
        // By when it ended (a current one counts as latest), then by when it started.
        static string Rank(ResumeEntry e) =>
            (e.Field(SectionTypes.Fields.Current) == "true" ? "9999-99" : e.Field(SectionTypes.Fields.End) is { Length: > 0 } end ? end : e.Field(SectionTypes.Fields.Start))
            + "|" + e.Field(SectionTypes.Fields.Start);

        foreach (var experience in experiences)
        {
            if (section.Entries.Any(e => e.Id == experience.Id) || section.Entries.Count >= ContentLimits.MaxEntriesPerSection) continue;
            var entry = new ResumeEntry
            {
                Id = experience.Id,
                Fields = new Dictionary<string, string>
                {
                    [SectionTypes.Fields.Title] = experience.Title, [SectionTypes.Fields.Employer] = experience.Employer,
                    [SectionTypes.Fields.Client] = experience.Client ?? "", [SectionTypes.Fields.Location] = experience.Location ?? "",
                    [SectionTypes.Fields.Start] = experience.Start, [SectionTypes.Fields.End] = experience.End ?? "",
                    [SectionTypes.Fields.Current] = experience.Current ? "true" : "",
                },
                Bullets = [],
            };
            var rank = Rank(entry);
            var at = section.Entries.FindIndex(e => string.CompareOrdinal(Rank(e), rank) < 0);
            section.Entries.Insert(at < 0 ? section.Entries.Count : at, entry);
        }
        return copy;
    }

    [GeneratedRegex(@"^(19|20)\d{2}-(0[1-9]|1[0-2])$")]
    private static partial Regex Month();
}
