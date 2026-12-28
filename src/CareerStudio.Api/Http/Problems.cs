using CareerStudio.Modules.Shared;
using Microsoft.AspNetCore.Diagnostics;
using Microsoft.AspNetCore.Mvc;

namespace CareerStudio.Api.Http;

public static class ProblemCodes
{
    /// <summary>Default machine code per status, used when a response carries no specific code.</summary>
    public static string ForStatus(int status) => status switch
    {
        400 => "malformed_request",
        401 => "unauthenticated",
        403 => "forbidden",
        404 => "not_found",
        405 => "method_not_allowed",
        409 => "invalid_state",
        412 => "stale_etag",
        413 => "payload_too_large",
        415 => "unsupported_media_type",
        422 => "validation_failed",
        428 => "if_match_required",
        429 => "rate_limited",
        503 => "service_unavailable",
        _ => "unexpected_error",
    };

    public static Task WriteAsync(HttpContext context, int status, string code, string detail)
    {
        context.Response.StatusCode = status;
        return context.RequestServices.GetRequiredService<IProblemDetailsService>().WriteAsync(new ProblemDetailsContext
        {
            HttpContext = context,
            ProblemDetails = new ProblemDetails { Status = status, Detail = detail, Extensions = { ["code"] = code } },
        }).AsTask();
    }
}

/// <summary>Maps expected application failures and bad requests to RFC 7807 responses.</summary>
public sealed class ProblemExceptionHandler(IProblemDetailsService problems, ILogger<ProblemExceptionHandler> logger) : IExceptionHandler
{
    public async ValueTask<bool> TryHandleAsync(HttpContext context, Exception exception, CancellationToken ct)
    {
        var problem = new ProblemDetails();

        switch (exception)
        {
            case AppException app:
                problem.Status = app.Status;
                problem.Detail = app.Message;
                problem.Extensions["code"] = app.Code;
                if (app is SendLimitException limit) context.Response.Headers.RetryAfter = limit.RetryAfterSeconds.ToString(System.Globalization.CultureInfo.InvariantCulture);
                if (app is ValidationFailedException validation) problem.Extensions["errors"] = validation.Errors;
                if (app is ExportBlockedException blocked) problem.Extensions["issues"] = blocked.Issues;
                break;

            case BadHttpRequestException bad:
                problem.Status = bad.StatusCode is >= 400 and < 500 ? bad.StatusCode : 400;
                problem.Detail = problem.Status == 413 ? "That is too large to send. Shorten the text or choose a smaller file, then try again." : "That could not be understood. Copy anything you typed, then reload the page and try again.";
                problem.Extensions["code"] = ProblemCodes.ForStatus(problem.Status.Value);
                break;

            case UnauthorizedAccessException:
                problem.Status = 401;
                problem.Detail = "Sign in to continue.";
                problem.Extensions["code"] = "unauthenticated";
                break;

            case OperationCanceledException when context.RequestAborted.IsCancellationRequested:
                return true; // client went away; nothing to write

            default:
                // Message only — exception data may contain user content and is not logged in full detail elsewhere.
                logger.LogError(exception, "Unhandled exception for {Method} {Path}", context.Request.Method, context.Request.Path);
                problem.Status = 500;
                problem.Detail = "Career Studio could not finish that. Wait a minute, then try again. If it keeps happening, copy anything you typed, then reload the page.";
                problem.Extensions["code"] = "unexpected_error";
                break;
        }

        context.Response.StatusCode = problem.Status!.Value;
        return await problems.TryWriteAsync(new ProblemDetailsContext { HttpContext = context, ProblemDetails = problem, Exception = exception });
    }
}
