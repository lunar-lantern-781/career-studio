using CareerStudio.Modules.Resumes.BusinessObjects;

namespace CareerStudio.Modules.Shared;

/// <summary>Base for expected failures. The API maps these to RFC 7807 responses in one place.</summary>
public abstract class AppException(int status, string code, string message) : Exception(message)
{
    public int Status { get; } = status;
    public string Code { get; } = code;
}

public sealed class NotFoundException(string what = "That item")
    : AppException(404, "not_found", $"{what} was not found. It may have been deleted. Go back to the list and open it again.");

public sealed class StateConflictException(string code, string message) : AppException(409, code, message);

public sealed class StaleETagException(string? message = null)
    : AppException(412, "stale_etag", message ?? "This resume was changed elsewhere. Reload it or save your edits as a copy.");

public sealed class IfMatchRequiredException()
    : AppException(428, "if_match_required", "This page is out of date. Copy anything you typed, then reload it and try again.");

public sealed class BadRequestException(string code, string message) : AppException(400, code, message);

public sealed class ValidationFailedException(IReadOnlyDictionary<string, string[]> errors)
    : AppException(422, "validation_failed", "Some details need a fix. Check the fields marked in the form, then save again.")
{
    public IReadOnlyDictionary<string, string[]> Errors { get; } = errors;

    public static ValidationFailedException For(string path, string message) =>
        new(new Dictionary<string, string[]> { [path] = [message] });
}

public sealed class ExportBlockedException(IReadOnlyList<ContentIssue> issues)
    : AppException(422, "export_blocked", "Resolve the blocking issues before exporting.")
{
    public IReadOnlyList<ContentIssue> Issues { get; } = issues;
}

public sealed class AiUnavailableException(string message) : AppException(503, "ai_unavailable", message);

public sealed class FileTooLargeException(int maxBytes)
    : AppException(413, "payload_too_large", $"The file is too large. The limit is {maxBytes / (1024 * 1024)} MB.");

public sealed class UnsupportedFileException(string message) : AppException(415, "unsupported_file", message);

public sealed class UnreadableFileException(string message) : AppException(422, "file_unreadable", message);

/// <summary>A sign-in or account request that was refused: wrong credentials (401), locked (429), closed (403).</summary>
public sealed class AccountException(int status, string code, string message) : AppException(status, code, message);

/// <summary>Too many sends: the API answers 429 with a Retry-After header of <see cref="RetryAfterSeconds"/>.</summary>
public sealed class SendLimitException(int retryAfterSeconds, string message) : AppException(429, "send_limit_reached", message)
{
    public int RetryAfterSeconds { get; } = retryAfterSeconds;
}

/// <summary>A failure on the far side of something the person asked for (502): the message says what to do next.</summary>
public sealed class UpstreamFailedException(string code, string message) : AppException(502, code, message);
