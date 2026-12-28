using System.Security.Claims;
using System.Threading.RateLimiting;
using CareerStudio.Api.Auth;
using CareerStudio.Api.Endpoints;
using CareerStudio.Api.Http;
using CareerStudio.Modules.Shared.Persistence;
using CareerStudio.Modules.Identity.Managers;
using CareerStudio.Modules.Shared;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.DataProtection.KeyManagement;
using Microsoft.AspNetCore.Diagnostics.HealthChecks;
using Microsoft.AspNetCore.HttpOverrides;

var builder = WebApplication.CreateBuilder(args);

// ---- Logging: structured JSON outside development. Request/response bodies are never logged. ----
if (!builder.Environment.IsDevelopment())
{
    builder.Logging.ClearProviders();
    builder.Logging.AddJsonConsole(o => o.IncludeScopes = true);
}

builder.WebHost.ConfigureKestrel(o => o.Limits.MaxRequestBodySize = 1024 * 1024);

// ---- Core services ----
builder.Services.AddCareerStudioCore(builder.Configuration);
builder.Services.AddHttpContextAccessor();
builder.Services.AddScoped<ICurrentUser, HttpCurrentUser>();
// The web app forwards browser requests to this API. The visitor's address and whether they used https are
// taken from the headers it adds, and only when the request comes from this same machine.
builder.Services.Configure<ForwardedHeadersOptions>(o =>
{
    o.ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto;
    // Hosted, the API has no public address: only the platform's own proxies and the web app can reach it, and
    // they are not on this machine. Their headers are then trusted, for as many hops as there are between a
    // visitor and the API, so that rate limits count per visitor instead of treating everyone as one.
    if (builder.Configuration.GetValue("Proxy:TrustForwardedHeaders", false))
    {
        o.KnownIPNetworks.Clear();
        o.KnownProxies.Clear();
        o.ForwardLimit = builder.Configuration.GetValue("Proxy:ForwardLimit", 2);
    }
});

// Sign-in cookies are sealed with keys that must survive a restart and be shared by every copy of the API.
if (builder.Configuration.GetValue("DataProtection:Database", false))
{
    builder.Services.AddDataProtection().SetApplicationName("CareerStudio");
    builder.Services.AddOptions<KeyManagementOptions>().Configure<IServiceScopeFactory>(
        (o, scopes) => o.XmlRepository = new DatabaseKeyRepository(scopes));
}

// ---- Errors: RFC 7807 everywhere ----
builder.Services.AddProblemDetails(o => o.CustomizeProblemDetails = ctx =>
{
    var status = ctx.ProblemDetails.Status ?? ctx.HttpContext.Response.StatusCode;
    ctx.ProblemDetails.Extensions.TryAdd("code", ProblemCodes.ForStatus(status));
    ctx.ProblemDetails.Extensions["traceId"] = ctx.HttpContext.TraceIdentifier;
});
builder.Services.AddExceptionHandler<ProblemExceptionHandler>();
builder.Services.Configure<RouteHandlerOptions>(o => o.ThrowOnBadRequest = true);

// ---- Authentication (ADR 0003) ----
var auth = builder.Configuration.GetSection("Auth").Get<AuthOptions>() ?? new AuthOptions();
if (auth.Mode == AuthOptions.ModeLocalSingleUser)
{
    if (!builder.Environment.IsDevelopment() && !auth.AllowLocalSingleUserOutsideDevelopment)
    {
        throw new InvalidOperationException(
            "Auth:Mode=LocalSingleUser has no credentials and is only allowed in the Development environment. " +
            "Configure a real authentication scheme, or set Auth:AllowLocalSingleUserOutsideDevelopment=true " +
            "for a deployment that is not reachable from any network you do not fully control.");
    }

    builder.Services.AddAuthentication(LocalSingleUserHandler.SchemeName)
        .AddScheme<AuthenticationSchemeOptions, LocalSingleUserHandler>(LocalSingleUserHandler.SchemeName, null);
}
else if (auth.Mode == AuthOptions.ModeAccounts)
{
    // ADR 0023. Handing the local data to the first account is only safe where the first account is the owner's.
    if (builder.Configuration.GetValue("Auth:FirstAccountTakesLocalData", false)
        && !builder.Environment.IsDevelopment() && !builder.Environment.IsEnvironment("Testing"))
        throw new InvalidOperationException("Auth:FirstAccountTakesLocalData is only allowed in the Development environment.");
    builder.Services.AddAccountSessions(builder.Environment.IsDevelopment());
}
else if (!builder.Environment.IsEnvironment("Testing"))
{
    throw new InvalidOperationException("Auth:Mode is not configured. Supported: Accounts, LocalSingleUser.");
}

builder.Services.AddAuthorizationBuilder()
    .SetFallbackPolicy(new AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build());

// ---- CORS: empty allowlist by default; the web app calls the API through a same-origin rewrite ----
var allowedOrigins = builder.Configuration.GetSection("Cors:AllowedOrigins").Get<string[]>() ?? [];
builder.Services.AddCors(o => o.AddDefaultPolicy(p =>
{
    if (allowedOrigins.Length > 0)
        p.WithOrigins(allowedOrigins).AllowAnyMethod()
            .WithHeaders("Content-Type", "If-Match", "Idempotency-Key", ApiMiddleware.ClientHeader, ApiMiddleware.CorrelationHeader)
            .WithExposedHeaders("ETag", "Location", ApiMiddleware.CorrelationHeader);
}));

// ---- Rate limiting (429) ----
var permitsPerMinute = builder.Configuration.GetValue("RateLimit:PermitsPerMinute", 600);
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.GlobalLimiter = PartitionedRateLimiter.Create<HttpContext, string>(context =>
    {
        if (context.Request.Path.StartsWithSegments("/health")) return RateLimitPartition.GetNoLimiter("health");
        var key = context.User.FindFirstValue(ClaimTypes.NameIdentifier)
            ?? context.Connection.RemoteIpAddress?.ToString() ?? "anonymous";
        return RateLimitPartition.GetFixedWindowLimiter(key, _ => new FixedWindowRateLimiterOptions
        {
            PermitLimit = permitsPerMinute,
            Window = TimeSpan.FromMinutes(1),
            QueueLimit = 0,
        });
    });
    // Uploads are costlier (file parsing, and an AI call when configured), so they get their own, tighter budget.
    var importsPerMinute = builder.Configuration.GetValue("RateLimit:ImportsPerMinute", 10);
    o.AddPolicy(ProfileEndpoints.ImportRateLimitPolicy, context => RateLimitPartition.GetFixedWindowLimiter(
        "imports:" + (context.User.FindFirstValue(ClaimTypes.NameIdentifier) ?? context.Connection.RemoteIpAddress?.ToString() ?? "anonymous"),
        _ => new FixedWindowRateLimiterOptions { PermitLimit = importsPerMinute, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    // Opening or dismissing a listing reads the kept search results: a roomy but real per-person limit.
    var listingsPerMinute = builder.Configuration.GetValue("RateLimit:ListingsPerMinute", 60);
    o.AddPolicy(ProfileEndpoints.ListingRateLimitPolicy, context => RateLimitPartition.GetFixedWindowLimiter(
        "listings:" + (context.User.FindFirstValue(ClaimTypes.NameIdentifier) ?? context.Connection.RemoteIpAddress?.ToString() ?? "anonymous"),
        _ => new FixedWindowRateLimiterOptions { PermitLimit = listingsPerMinute, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    // Sign-in and registration: few tries a minute from one address, so passwords cannot be guessed in bulk.
    var authPerMinute = builder.Configuration.GetValue("RateLimit:AuthPerMinute", 10);
    o.AddPolicy(AuthEndpoints.RateLimitPolicy, context => RateLimitPartition.GetFixedWindowLimiter(
        "auth:" + (context.Connection.RemoteIpAddress?.ToString() ?? "anonymous"),
        _ => new FixedWindowRateLimiterOptions { PermitLimit = authPerMinute, Window = TimeSpan.FromMinutes(1), QueueLimit = 0 }));
    o.OnRejected = async (ctx, _) =>
    {
        ctx.HttpContext.Response.Headers.RetryAfter = "60";
        await ProblemCodes.WriteAsync(ctx.HttpContext, 429, "rate_limited", "You are doing that too often. Wait a minute, then try again.");
    };
});

builder.Services.AddHealthChecks().AddDbContextCheck<CareerStudioDbContext>("database", tags: ["ready"]);

var app = builder.Build();

app.UseForwardedHeaders();
app.UseCorrelationId();
app.UseExceptionHandler();
app.UseStatusCodePages();
app.UseSecurityHeaders();
app.UseCors();
app.UseClientHeaderGuard();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

app.MapHealthChecks("/health/live", new HealthCheckOptions { Predicate = _ => false }).AllowAnonymous();
app.MapHealthChecks("/health/ready", new HealthCheckOptions { Predicate = c => c.Tags.Contains("ready") }).AllowAnonymous();

app.MapGroup("/api/v1").MapAuthEndpoints(accounts: auth.Mode == AuthOptions.ModeAccounts).MapResumeEndpoints().MapProfileEndpoints().MapPositionEndpoints().MapMailEndpoints().MapNetworkEndpoints();
app.MapMailHooks();

// ---- Database: migrate + seed reference data ----
if (!app.Environment.IsEnvironment("Testing"))
{
    await using var scope = app.Services.CreateAsyncScope();
    await scope.ServiceProvider.GetRequiredService<DatabaseInitializer>().InitializeAsync(
        migrate: app.Configuration.GetValue("Database:MigrateOnStartup", false),
        seedLocalUser: auth.Mode == AuthOptions.ModeLocalSingleUser);
}

app.Run();

public partial class Program;
