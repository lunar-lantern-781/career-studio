using System.Text.RegularExpressions;

namespace CareerStudio.Api.Http;

public static partial class ApiMiddleware
{
    public const string CorrelationHeader = "X-Correlation-Id";
    public const string ClientHeader = "X-CareerStudio-Client";

    [GeneratedRegex("^[A-Za-z0-9._-]{1,64}$")]
    private static partial Regex CorrelationPattern();

    /// <summary>Echoes or generates a correlation ID and adds it to the logging scope.</summary>
    public static IApplicationBuilder UseCorrelationId(this IApplicationBuilder app) => app.Use(async (context, next) =>
    {
        var supplied = context.Request.Headers[CorrelationHeader].ToString();
        var id = CorrelationPattern().IsMatch(supplied) ? supplied : Guid.NewGuid().ToString("N");
        context.TraceIdentifier = id;
        context.Response.Headers[CorrelationHeader] = id;

        var logger = context.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("CareerStudio.Request");
        using (logger.BeginScope(new Dictionary<string, object> { ["CorrelationId"] = id }))
        {
            await next();
        }
    });

    public static IApplicationBuilder UseSecurityHeaders(this IApplicationBuilder app) => app.Use(async (context, next) =>
    {
        var headers = context.Response.Headers;
        headers.XContentTypeOptions = "nosniff";
        headers.XFrameOptions = "DENY";
        headers["Referrer-Policy"] = "no-referrer";
        headers.ContentSecurityPolicy = "default-src 'none'; frame-ancestors 'none'";
        headers.CacheControl = "no-store";
        await next();
    });

    /// <summary>
    /// CSRF guard: unsafe methods must carry a custom header. Browsers cannot attach it cross-site
    /// without a CORS preflight, which the (empty by default) CORS allowlist rejects.
    /// </summary>
    public static IApplicationBuilder UseClientHeaderGuard(this IApplicationBuilder app) => app.Use(async (context, next) =>
    {
        var method = context.Request.Method;
        var unsafeMethod = !(HttpMethods.IsGet(method) || HttpMethods.IsHead(method) || HttpMethods.IsOptions(method));
        if (unsafeMethod && context.Request.Path.StartsWithSegments("/api")
            && !context.Request.Headers.ContainsKey(ClientHeader))
        {
            await ProblemCodes.WriteAsync(context, 400, "csrf_header_missing", "Copy anything you typed, then reload the page and try again.");
            return;
        }
        await next();
    });
}
