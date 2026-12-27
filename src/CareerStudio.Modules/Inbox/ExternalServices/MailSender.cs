using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json;
using CareerStudio.Modules.Inbox.BusinessObjects;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Inbox.ExternalServices;

/// <summary>What Gmail answered when a message was sent: the id it gave the message.</summary>
public sealed record SentMail(string MessageId);

/// <summary>How a send failed. <see cref="Unknown"/> means Gmail may have sent it: the answer never came.</summary>
public enum MailSendFailure { Rejected, Reconnect, Unknown }

public sealed class MailSendException(string message, MailSendFailure failure) : Exception(message)
{
    public MailSendFailure Failure { get; } = failure;
}

/// <summary>
/// The one way a message leaves the application: the reply a person previewed and pressed Send on (decision of 2026-12-17).
/// Everything that sends goes through this interface, so tests register a fake and nothing real is ever sent.
/// </summary>
public interface IMailSender
{
    /// <summary>False when this copy of the application must not send (<c>Mail:SendEnabled</c>). Test fakes send nothing real and are on.</summary>
    bool Enabled => true;

    /// <summary>Sends <paramref name="mail"/> from the mailbox the refresh token belongs to, in its conversation when a thread is given.</summary>
    Task<SentMail> SendAsync(string refreshToken, DraftEmail mail, CancellationToken ct);
}

/// <summary>Sends through Gmail (users.messages.send) with the permission already granted (gmail.compose). No new scope.</summary>
public sealed class GoogleMailSender : IMailSender
{
    private const string TokenUrl = "https://oauth2.googleapis.com/token";
    private const string SendUrl = "https://gmail.googleapis.com/gmail/v1/users/me/messages/send";
    private readonly HttpClient _http;
    private readonly GmailOptions _options;
    private readonly ILogger<GoogleMailSender> _logger;
    private readonly bool _enabled;

    public GoogleMailSender(HttpClient http, IOptions<GmailOptions> options, IOptions<Managers.MailOptions> mail, IHostEnvironment environment, ILogger<GoogleMailSender> logger)
    {
        // A second lock on the door: the real sender cannot even be built in the test environment.
        if (environment.IsEnvironment("Testing")) throw new InvalidOperationException("The real mail sender must not be used in the test environment.");
        (_http, _options, _logger) = (http, options.Value, logger);
        _enabled = mail.Value.SendEnabled;
        _http.Timeout = TimeSpan.FromSeconds(30);
    }

    public bool Enabled => _enabled;

    public async Task<SentMail> SendAsync(string refreshToken, DraftEmail mail, CancellationToken ct)
    {
        // Off unless the deployment switches it on: a developer's machine with real Gmail keys cannot send by accident.
        if (!_enabled) throw new MailSendException("Sending is switched off in this copy.", MailSendFailure.Rejected);
        // Step 1, nothing is sent yet: any failure here is a clean failure.
        string access;
        try
        {
            using var tokenResponse = await _http.PostAsync(TokenUrl, new FormUrlEncodedContent(new Dictionary<string, string>
            {
                ["refresh_token"] = refreshToken, ["grant_type"] = "refresh_token", ["client_id"] = _options.ClientId.Trim(), ["client_secret"] = _options.ClientSecret.Trim(),
            }), ct);
            var json = await tokenResponse.Content.ReadFromJsonAsync<JsonElement>(ct);
            if (!tokenResponse.IsSuccessStatusCode)
            {
                var error = Text(json, "error");
                _logger.LogWarning("Google refused a token request when sending: {Status} {Error}", (int)tokenResponse.StatusCode, error);
                throw new MailSendException("Google did not accept the connection.", error == "invalid_grant" ? MailSendFailure.Reconnect : MailSendFailure.Rejected);
            }
            access = Text(json, "access_token");
        }
        catch (Exception e) when (e is HttpRequestException or JsonException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            throw new MailSendException("Google could not be reached.", MailSendFailure.Rejected);
        }

        var raw = Convert.ToBase64String(DraftMime.Build(mail)).Replace('+', '-').Replace('/', '_').TrimEnd('=');
        object message = mail.ThreadId is { Length: > 0 } thread ? new { raw, threadId = thread } : new { raw };

        // Step 2, the send: from here on a lost answer means the message may have gone.
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, SendUrl) { Content = JsonContent.Create(message) };
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", access);
            using var response = await _http.SendAsync(request, ct);
            var status = (int)response.StatusCode;
            if (!response.IsSuccessStatusCode)
            {
                var reasons = await ReasonsAsync(response, ct);
                _logger.LogWarning("Gmail answered {Status} ({Reasons}) when a reply was sent.", status, string.Join(",", reasons));
                if (status >= 500) throw new MailSendException("Gmail did not confirm the message.", MailSendFailure.Unknown);
                // Only a refusal about the permission or the sign-in means "connect again". A 403 for the sending limit or anything else is a plain refusal.
                var reconnect = status == 401 || (status == 403 && reasons.Any(r => ReconnectReasons.Contains(r)));
                throw new MailSendException("Gmail did not accept the message.", reconnect ? MailSendFailure.Reconnect : MailSendFailure.Rejected);
            }
            var id = Text(await response.Content.ReadFromJsonAsync<JsonElement>(ct), "id");
            return id.Length > 0 ? new SentMail(id) : throw new MailSendException("Gmail did not confirm the message.", MailSendFailure.Unknown);
        }
        catch (Exception e) when (e is HttpRequestException or JsonException or TaskCanceledException or OperationCanceledException)
        {
            throw new MailSendException("Gmail did not answer.", MailSendFailure.Unknown);
        }
    }

    /// <summary>The reasons Gmail gives for the permission or sign-in being wrong.</summary>
    private static readonly HashSet<string> ReconnectReasons = new(StringComparer.OrdinalIgnoreCase)
    {
        "insufficientPermissions", "authError", "ACCESS_TOKEN_SCOPE_INSUFFICIENT", "UNAUTHENTICATED", "invalid_grant", "forbiddenScope",
    };

    /// <summary>The short reason codes in a Google error body (<c>error.errors[].reason</c>, <c>error.details[].reason</c>, <c>error.status</c>); never the message text.</summary>
    internal static IReadOnlyList<string> Reasons(JsonElement body)
    {
        var found = new List<string>();
        if (body.ValueKind != JsonValueKind.Object || !body.TryGetProperty("error", out var error) || error.ValueKind != JsonValueKind.Object) return found;
        found.Add(Text(error, "status"));
        foreach (var list in new[] { "errors", "details" })
            if (error.TryGetProperty(list, out var items) && items.ValueKind == JsonValueKind.Array)
                foreach (var item in items.EnumerateArray()) found.Add(Text(item, "reason"));
        return found.Where(r => r.Length is > 0 and <= 80).ToList();
    }

    private static async Task<IReadOnlyList<string>> ReasonsAsync(HttpResponseMessage response, CancellationToken ct)
    {
        try { return Reasons(await response.Content.ReadFromJsonAsync<JsonElement>(ct)); }
        catch (Exception e) when (e is JsonException or NotSupportedException or InvalidOperationException) { return []; }
    }

    private static string Text(JsonElement element, string name) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() ?? "" : "";
}
