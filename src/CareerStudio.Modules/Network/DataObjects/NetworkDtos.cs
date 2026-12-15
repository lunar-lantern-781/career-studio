namespace CareerStudio.Modules.Network.DataObjects;

/// <summary>A contact an employer published, with where and when it was found and last seen.</summary>
public sealed record PublishedContactDto(Guid Id, string? Name, string? Title, string Company, string Kind, string? Email, string? Phone, string? ProfileUrl,
    string? Location, string? Industry, string? Specialization, string Source, string SourceUrl, DateTime FirstSeenAt, DateTime LastVerifiedAt, int OpenJobs, Guid? SavedId);

/// <summary>A recruiter who emailed the person about a job: their own data, from their job emails.</summary>
public sealed record EmailContactDto(Guid LeadId, string Name, string Email, string? Company, string JobTitle, DateTime ReceivedAt, Guid? PositionId, Guid? SavedId);

public sealed record SearchLink(string Label, string Url);

public sealed record LinkedJobDto(Guid Id, string Title, string? ClientName, string Stage);

public sealed record ReminderDto(Guid Id, Guid ContactId, string ContactName, DateTime DueAt, string Note, DateTime? DoneAt);

public sealed record OutreachDto(Guid Id, Guid ContactId, string ContactName, Guid? PositionId, string? PositionTitle, string Kind, string? Subject, string Body,
    string Method, string? Model, IReadOnlyList<string> Warnings, IReadOnlyList<string> ToFill, DateTime CreatedAt, DateTime? SentAt, DateTime? ResponseAt,
    string? ResponseNote, bool InGmail, string? To);

public sealed record SavedContactDto(Guid Id, string Name, string? Title, string? Company, string Kind, string? Email, string? Phone, string? ProfileUrl,
    string? Location, string? Specialization, string Source, string? SourceUrl, string? Notes, string Stage, DateTime CreatedAt, DateTime UpdatedAt,
    DateTime? LastContactedAt, IReadOnlyList<LinkedJobDto> Jobs, ReminderDto? NextReminder, int Messages, string LinkedInSearch);

/// <summary>Who to talk to about one of the person's jobs: the ones named on it, others at the employer, and the ones they saved for it.</summary>
public sealed record JobRecruitersDto(IReadOnlyList<PublishedContactDto> Confirmed, IReadOnlyList<EmailContactDto> FromEmail, IReadOnlyList<PublishedContactDto> AtCompany,
    IReadOnlyList<SavedContactDto> Saved, IReadOnlyList<SearchLink> Search, string? Company);

public sealed record NetworkSearchDto(IReadOnlyList<PublishedContactDto> Contacts, int Total, IReadOnlyList<EmailContactDto> FromEmail, IReadOnlyList<SearchLink> Search,
    IReadOnlyList<string> Industries);

public sealed record NetworkOverviewDto(int Contacts, int RemindersDue, int MessagesThisMonth, int AiMessagesLeft, bool AiEnabled, int AiMessagesLimit = 0);

public sealed record ContactRequest(string? Name, string? Title, string? Company, string? Kind, string? Email, string? Phone, string? ProfileUrl,
    string? Location, string? Specialization, string? Notes, string? Stage);

public sealed record SaveContactRequest(Guid? ContactId, Guid? LeadId, Guid? PositionId);

public sealed record LinkJobRequest(Guid? PositionId, bool? Linked);

public sealed record WriteOutreachRequest(string? Kind, Guid? PositionId);

public sealed record OutreachUpdateRequest(bool? Sent, bool? Responded, string? ResponseNote);

public sealed record ReminderRequest(DateTime? DueAt, string? Note);
