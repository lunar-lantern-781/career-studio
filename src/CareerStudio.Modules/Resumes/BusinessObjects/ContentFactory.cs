namespace CareerStudio.Modules.Resumes.BusinessObjects;

public static class ContentFactory
{
    /// <summary>
    /// A blank resume with the standard sections in the default order
    /// (Summary → Skills → Experience → Education). All sections start empty.
    /// </summary>
    public static ResumeContent Blank() => new()
    {
        Sections =
        [
            NewSection(SectionTypes.Summary),
            NewSection(SectionTypes.Skills),
            NewSection(SectionTypes.Experience),
            NewSection(SectionTypes.Education),
        ],
    };

    public static ResumeSection NewSection(string type) => new()
    {
        Id = NewId("sec"),
        Type = type,
        Title = SectionTypes.All[type].DefaultTitle,
        Visible = true,
    };

    public static string NewId(string prefix) => $"{prefix}_{Guid.NewGuid():N}";
}
