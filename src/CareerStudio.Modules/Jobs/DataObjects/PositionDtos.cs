namespace CareerStudio.Modules.Jobs.DataObjects;

/// <param name="Keywords">Optional words the tailored resume should cover where it truthfully can.</param>
/// <param name="Notes">Optional notes on what to emphasise.</param>
public sealed record CreatePositionRequest(string? Title, string? ClientName, string? Description, List<string?>? Keywords = null, string? Notes = null)
{
    /// <summary>1 to 3, or null for as many pages as the resume it is tailored from.</summary>
    public int? PageTarget { get; init; }
    /// <summary>The posting's own address, when the job comes from a listing: an http or https address.</summary>
    public string? ApplyUrl { get; init; }
    /// <summary>Where the posting was found, in words, when known.</summary>
    public string? Source { get; init; }
    /// <summary>The listing this job was made from (its id in search results), when it was made from one. Used to keep the opened listing's snapshot with the job.</summary>
    public string? ListingId { get; init; }
}

public sealed record SetPageTargetRequest(int? Pages);

public sealed record SetExperiencesRequest(List<BusinessObjects.JobExperienceInput?>? Experiences);

/// <param name="Have">Requirements from the latest analysis's gaps that the person says they do have.</param>
public sealed record ConfirmExperienceRequest(List<string?>? Have);

/// <param name="TailoredCount">How many resumes tailored for this position still exist (its versions).</param>
/// <param name="LastTailoredAt">When the newest of them was created; null when there are none.</param>
/// <param name="ResumeCount">Every resume that belongs to this position alone: the tailored ones and one uploaded for it.</param>
/// <param name="Stage">Where the application stands: saved, applied, interviewing, offer or closed.</param>
/// <param name="HasReply">True when a reply to the recruiter has been written for it.</param>
/// <param name="HasPrep">True when interview preparation has been made for it.</param>
public sealed record PositionSummaryDto(Guid Id, string Title, string? ClientName, DateTime CreatedAt, AnalysisSummaryDto? Analysis,
    int TailoredCount = 0, DateTime? LastTailoredAt = null, int ResumeCount = 0, string Stage = PositionStages.Saved, bool HasReply = false, bool HasPrep = false)
{
    /// <summary>The stage as the track shows it: saved, tailored (a saved job with a tailored resume), applied, interviewing, offer or closed.</summary>
    public string Pipeline { get; init; } = Stage;
    public DateTime? AppliedAt { get; init; }
    public DateTime? InterviewAt { get; init; }
    public DateTime? OfferAt { get; init; }
    public DateTime? ClosedAt { get; init; }
    public DateTime? ReplySentAt { get; init; }
}

/// <param name="Stage">One of saved, applied, interviewing, offer, closed.</param>
public sealed record SetStageRequest(string? Stage)
{
    /// <summary>
    /// When it happened, as the person says: the interview's date, or the day they applied or closed the job. Left out, now is
    /// used for applied, offer and closed; an interview then has no date.
    /// </summary>
    public DateTime? On { get; init; }
}

/// <summary>"You said you sent it": whether the person says they sent the stored reply, and when.</summary>
public sealed record SetReplySentRequest(bool? Sent, DateTime? On = null);

/// <summary>Where one job stands, as the stage track shows it. Every date is the person's own word.</summary>
public sealed record StageDatesDto(string Stage, string Pipeline, DateTime? ChangedAt, DateTime? AppliedAt, DateTime? InterviewAt, DateTime? OfferAt, DateTime? ClosedAt, DateTime? ReplySentAt);

public sealed record AnalysisSummaryDto(int MatchScore, string Method, DateTime CreatedAt);

public sealed record PositionDto(Guid Id, string Title, string? ClientName, string Description, DateTime CreatedAt, JobAnalysisDto? Analysis, ClientBriefDto? ClientBrief = null)
{
    public IReadOnlyList<string> Keywords { get; init; } = [];
    public string? Notes { get; init; }
    /// <summary>The email the job came from, when it came from Job emails; null otherwise.</summary>
    public PositionSourceEmailDto? SourceEmail { get; init; }
    /// <summary>The posting to apply at, when the job came from a listing.</summary>
    public string? ApplyUrl { get; init; }
    /// <summary>Where that posting was found, in words, when known.</summary>
    public string? Source { get; init; }
    /// <summary>Where the application stands: saved, applied, interviewing, offer or closed.</summary>
    public string Stage { get; init; } = PositionStages.Saved;
    /// <summary>The stage as the track shows it (a saved job with a tailored resume is tailored), and the dates the person gave.</summary>
    public StageDatesDto? Track { get; init; }
    /// <summary>Set when the reply was sent from the app (time, recipient, attachment name); null otherwise.</summary>
    public Inbox.DataObjects.ReplySentDto? ReplySent { get; init; }
    /// <summary>Sends of earlier versions of the reply, newest first (at most 5).</summary>
    public IReadOnlyList<Inbox.DataObjects.ReplySentDto> EarlierSends { get; init; } = [];
    /// <summary>The resume tailoring for this position starts from, or null when there is none yet.</summary>
    public PositionBaseResumeDto? BaseResume { get; init; }
    /// <summary>The number of pages chosen for the tailored resume, or null for "the same as the resume it is tailored from".</summary>
    public int? PageTarget { get; init; }
    /// <summary>Positions the person added for this job only. They appear in the tailored resume, not in the resume it is made from.</summary>
    public IReadOnlyList<BusinessObjects.JobExperience> Experiences { get; init; } = [];
}

/// <summary>What is kept for a position's reply: the recruiter's email as pasted, and the latest reply written, if any.</summary>
public sealed record PositionReplyDto(string? RecruiterEmail, ReplyDto? Reply)
{
    /// <summary>When the person said they sent this reply; null until they do.</summary>
    public DateTime? SentAt { get; init; }
    /// <summary>Set when the reply was sent from the app (time, recipient, attachment name); null otherwise.</summary>
    public Inbox.DataObjects.ReplySentDto? ReplySent { get; init; }
    /// <summary>Sends of earlier versions of the reply, newest first (at most 5).</summary>
    public IReadOnlyList<Inbox.DataObjects.ReplySentDto> EarlierSends { get; init; } = [];
    /// <summary>The email this job came from (Job emails), so the Reply tab needs no pasting; null for a job that did not come from email.</summary>
    public PositionSourceEmailDto? SourceEmail { get; init; }
}

/// <summary>The email a job was created from. Only the owner of the job ever sees it. Nothing here is invented: it is what the email said.</summary>
/// <param name="ReplyTo">Where the sender asked replies to go, when that is not where it came from.</param>
/// <param name="Body">The email's text, cleaned (what became the job description).</param>
/// <param name="HasDraft">A draft of the reply is waiting in the person's own Gmail (false once a reply was sent from the app).</param>
/// <param name="PreparedAt">When a reply was last prepared from it; null if none has been.</param>
public sealed record PositionSourceEmailDto(Guid LeadId, string FromName, string FromAddress, string? ReplyTo, string Subject, DateTime ReceivedAt,
    string Body, bool HasDraft, DateTime? PreparedAt)
{
    /// <summary>A reply was sent from the app, so <see cref="HasDraft"/> is false, but a draft made earlier may still be in Gmail: the app never deletes it.</summary>
    public bool DraftMayRemain { get; init; }
}

/// <param name="To">The recruiter's address found in their email, if one was.</param>
/// <param name="ToFill">Gaps left in square brackets for the person to fill in before sending.</param>
/// <param name="ResumeId">The resume to attach: the latest one tailored for the position, or the one it is tailored from.</param>
public sealed record ReplyDto(string Subject, string Body, string? To, IReadOnlyList<string> ToFill, IReadOnlyList<string> Warnings,
    string Method, string? Model, DateTime CreatedAt, Guid? ResumeId = null, string? ResumeName = null);

public sealed record WriteReplyRequest(string? RecruiterEmail);

/// <param name="ForThisJob">True when it was uploaded for this position; false when it is the profile's base resume.</param>
/// <param name="Pages">How many pages that resume is: of the uploaded file when one is kept, otherwise of the standard layout.</param>
public sealed record PositionBaseResumeDto(Guid Id, string Name, bool ForThisJob, int Pages = 1);

/// <summary>What the web says about the client. Research, not fact checked by the application; sources are listed so it can be verified.</summary>
public sealed record ClientBriefDto(string Summary, IReadOnlyList<ClientSourceDto> Sources, string? Model, DateTime CreatedAt);

public sealed record ClientSourceDto(string Title, string Url);

/// <summary>How a position compares with the person's profile.</summary>
/// <param name="MatchScore">0–100, calculated by the application from <paramref name="Requirements"/> (never by the model).</param>
/// <param name="Method"><c>ai</c> or <c>basic</c>.</param>
public sealed record JobAnalysisDto(
    Guid Id,
    int MatchScore,
    string Summary,
    IReadOnlyList<RequirementDto> Requirements,
    IReadOnlyList<string> StrengthsToLead,
    IReadOnlyList<string> Keywords,
    string Method,
    string? Model,
    DateTime CreatedAt,
    IReadOnlyList<string> Warnings);

/// <param name="Importance"><c>must</c> or <c>nice</c>.</param>
/// <param name="Status"><c>have</c> when the profile contains it, otherwise <c>missing</c>. Decided by the application.</param>
/// <param name="ProfileSkill">The profile skill that covers it, exactly as the person named it; null when missing.</param>
/// <param name="Evidence">The words in the description this came from, or empty.</param>
public sealed record RequirementDto(string Skill, string Importance, string Status, string? ProfileSkill, string Evidence);

/// <summary>Preparation for the interview for one position. Everything about what the person knows is decided by the application from their profile.</summary>
/// <param name="RoleFocus">What the person hired will mainly do, and so what the interview will mainly test. Empty without AI.</param>
/// <param name="Method"><c>ai</c> or <c>basic</c>.</param>
public sealed record InterviewPrepDto(
    string RoleFocus, IReadOnlyList<PrepExpectationDto> Expectations, IReadOnlyList<PrepTopicDto> Topics, IReadOnlyList<PrepQuestionDto> Questions,
    IReadOnlyList<PrepStoryDto> Stories, string Method, string? Model, DateTime CreatedAt, IReadOnlyList<string> Warnings);

/// <param name="Evidence">The words in the description this came from, or empty.</param>
public sealed record PrepExpectationDto(string Area, string Why, string Evidence);

/// <param name="Priority"><c>high</c>, <c>medium</c> or <c>low</c>.</param>
/// <param name="Status"><c>learn</c> (not in the profile), <c>refresh</c> (in the profile) or <c>strong</c> (advanced, expert or a top strength). Decided by the application.</param>
/// <param name="ProfileSkill">The profile skill that covers it, as the person named it; null when there is none.</param>
public sealed record PrepTopicDto(string Topic, string Priority, string Status, string? ProfileSkill, IReadOnlyList<string> WhatToKnow, string Evidence)
{
    /// <summary>The topic explained in depth, once the person has asked for it; null until then.</summary>
    public PrepTopicDetailDto? Detail { get; init; }
}

/// <summary>A topic explained in depth: each thing to know as an answer, with an example. Written by AI; a study aid, not checked for correctness.</summary>
public sealed record PrepTopicDetailDto(string Overview, IReadOnlyList<PrepPointDetailDto> Points, IReadOnlyList<string> Mistakes, string? Model, DateTime CreatedAt);

/// <param name="Example">Code, a query or a worked case, kept line by line; empty when there is none.</param>
/// <param name="SayIt">A sentence or two to open the answer with; may be empty.</param>
public sealed record PrepPointDetailDto(string Point, string Explanation, string Example, string SayIt);

/// <param name="More">True to go deeper on a topic that is already explained: further points are added to what is there.</param>
public sealed record ExplainTopicRequest(string? Topic, bool More = false);

/// <param name="What"><c>questions</c> or <c>topics</c>.</param>
/// <param name="Kind">For questions: one kind to ask for, or null for a mix.</param>
public sealed record MorePrepRequest(string? What, string? Kind = null);

/// <param name="Kind"><c>technical</c>, <c>coding</c>, <c>system_design</c>, <c>behavioral</c> or <c>role</c>.</param>
/// <param name="Topic">One of the topics' names, or empty.</param>
public sealed record PrepQuestionDto(string Question, string Kind, string Topic, IReadOnlyList<string> GoodAnswer)
{
    /// <summary>A full answer, once the person has asked for one; null until then.</summary>
    public PrepAnswerDto? Answer { get; init; }
}

/// <summary>A full answer to a question, written by AI as a study aid.</summary>
/// <param name="FromResume">True for a behavioural question: drafted from what the person's resume states, for them to correct.</param>
/// <param name="ToFill">Gaps left in square brackets for the person to fill in with what really happened.</param>
public sealed record PrepAnswerDto(string Answer, string Example, IReadOnlyList<string> FollowUps, bool FromResume, IReadOnlyList<string> ToFill, string? Model, DateTime CreatedAt);

public sealed record AnswerQuestionRequest(string? Question);

/// <summary>What a visitor gives for a preview of interview preparation: a job description if they have one, otherwise a role, skill or topic.</summary>
public sealed record PrepPreviewRequest(string? Description, string? Topic);

/// <summary>
/// A preview of interview preparation for someone without an account: the start of what an account gets. Nothing
/// is matched to a profile (they have none) and nothing is kept.
/// </summary>
/// <param name="FromDescription">True when it was made from a job description; false when from a role, skill or topic.</param>
/// <param name="Method"><c>ai</c> or <c>basic</c>.</param>
public sealed record PrepPreviewDto(string RoleFocus, IReadOnlyList<PrepExpectationDto> Expectations, IReadOnlyList<PrepPreviewTopicDto> Topics,
    IReadOnlyList<PrepPreviewQuestionDto> Questions, bool FromDescription, string Method);

public sealed record PrepPreviewTopicDto(string Topic, string Priority, IReadOnlyList<string> WhatToKnow);

public sealed record PrepPreviewQuestionDto(string Question, string Kind, IReadOnlyList<string> GoodAnswer);

/// <param name="FromWork">A position from the person's own resume, as its line reads.</param>
public sealed record PrepStoryDto(string About, string FromWork, string Prompt);

/// <summary>What a resume has to do with a job: it was tailored for it, or uploaded to be tailored from for it.</summary>
/// <param name="Kind"><c>tailored</c> or <c>source</c>.</param>
public sealed record ResumeLinkDto(Guid ResumeId, Guid PositionId, string Title, string? ClientName, string Kind, DateTime At);

/// <summary>Which resume is the base one and which resumes belong to which job, so a library can be arranged by them.</summary>
public sealed record ResumeLinksDto(Guid? BaseResumeId, IReadOnlyList<ResumeLinkDto> Links);
