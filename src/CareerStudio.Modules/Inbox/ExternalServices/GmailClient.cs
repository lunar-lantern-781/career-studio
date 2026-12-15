using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using CareerStudio.Modules.Inbox.BusinessObjects;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Inbox.ExternalServices;

/// <summary>The application's own registration with Google. Without it no mailbox can be connected.</summary>
public sealed class GmailOptions
{
    public string ClientId { get; set; } = "";
    public string ClientSecret { get; set; } = "";
}

/// <param name="CanDraft">True when the person also allowed drafts to be made.</param>
public sealed record GmailGrant(string RefreshToken, string Address, bool CanDraft = false);

/// <summary>One email from the mailbox: the sender line as written, the subject, and its text.</summary>
public sealed record GmailMessage(string Id, string From, string Subject, string Text, DateTime ReceivedAt)
{
    /// <summary>The conversation it belongs to in the mailbox.</summary>
    public string? ThreadId { get; init; }
    /// <summary>Its own Message-ID header, which a reply names so that mail programs keep the two together.</summary>
    public string? MessageIdHeader { get; init; }
    /// <summary>The Reply-To header, when the sender set one.</summary>
    public string? ReplyTo { get; init; }
}

/// <summary>A reply to leave in the mailbox as a draft, for the person to read and send themselves.</summary>
/// <param name="ThreadId">The conversation to put it in, if known.</param>
/// <param name="InReplyTo">The Message-ID of the email it answers, if known.</param>
public sealed record DraftEmail(string To, string Subject, string Body, string? ThreadId, string? InReplyTo, DraftAttachment? Attachment);

public sealed record DraftAttachment(string FileName, string ContentType, byte[] Bytes);

/// <param name="reconnect">True when Google no longer accepts the permission: the person has to connect again.</param>
public sealed class GmailException(string message, bool reconnect = false) : Exception(message)
{
    public bool Reconnect { get; } = reconnect;
}

/// <summary>
/// Reading a person's Gmail with the permission they gave (ADR 0039). The permission asked for is read-only:
/// nothing can be sent, changed or deleted with it.
/// </summary>
public interface IGmailClient
{
    bool IsConfigured { get; }
    /// <summary>The address on Google's site where the person is asked to allow read access.</summary>
    string AuthUrl(string state, string redirectUri);
    /// <summary>Turns the code Google sends back into a lasting permission, and says whose mailbox it is.</summary>
    Task<GmailGrant> ExchangeAsync(string code, string redirectUri, CancellationToken ct);
    /// <summary>Inbox mail received after <paramref name="since"/>, newest first, leaving out promotions and social mail, or (<paramref name="promotions"/>) only the Promotions tab.</summary>
    Task<IReadOnlyList<GmailMessage>> RecentAsync(string refreshToken, DateTime since, int max, CancellationToken ct, bool promotions = false);
    /// <summary>Tells Google the permission is given up. Best effort.</summary>
    Task RevokeAsync(string refreshToken, CancellationToken ct);
    /// <summary>Leaves a reply in the mailbox as a draft. It is not sent: only the person can do that, in Gmail. Returns the draft's id.</summary>
    Task<string> CreateDraftAsync(string refreshToken, DraftEmail draft, CancellationToken ct);
}

public sealed class GoogleGmailClient(HttpClient http, IOptions<GmailOptions> options, ILogger<GoogleGmailClient> logger) : IGmailClient
{
    public const string ReadScope = "https://www.googleapis.com/auth/gmail.readonly";
    /// <summary>Lets a draft be made. It is asked for so that a prepared reply can wait in the person's own mailbox.</summary>
    public const string DraftScope = "https://www.googleapis.com/auth/gmail.compose";
    public const string Scope = ReadScope + " " + DraftScope;
    private const string TokenUrl = "https://oauth2.googleapis.com/token";
    private const string Api = "https://gmail.googleapis.com/gmail/v1/users/me/";
    private readonly GmailOptions _options = options.Value;

    public bool IsConfigured => Managers.MailOptions.Given(_options.ClientId).Length > 0 && Managers.MailOptions.Given(_options.ClientSecret).Length > 0;

    public string AuthUrl(string state, string redirectUri) =>
        "https://accounts.google.com/o/oauth2/v2/auth?" + string.Join('&', new Dictionary<string, string>
        {
            ["client_id"] = _options.ClientId.Trim(), ["redirect_uri"] = redirectUri, ["response_type"] = "code", ["scope"] = Scope,
            // "offline" and "consent" together are what make Google hand over a lasting permission, every time.
            ["access_type"] = "offline", ["prompt"] = "consent", ["state"] = state,
        }.Select(p => $"{p.Key}={Uri.EscapeDataString(p.Value)}"));

    public async Task<GmailGrant> ExchangeAsync(string code, string redirectUri, CancellationToken ct)
    {
        var token = await TokenAsync(new() { ["code"] = code, ["redirect_uri"] = redirectUri, ["grant_type"] = "authorization_code" }, ct);
        var refresh = Text(token, "refresh_token");
        if (refresh.Length == 0) throw new GmailException("Google did not give a lasting permission. Try connecting again.");
        var profile = await GetAsync("profile", Text(token, "access_token"), ct);
        // What was actually allowed: the person can untick the drafts permission on Google's page.
        var allowed = Text(token, "scope").Split(' ', StringSplitOptions.RemoveEmptyEntries);
        return new GmailGrant(refresh, Text(profile, "emailAddress"), allowed.Contains(DraftScope));
    }

    /// <summary>The Gmail search for a look at the inbox. Social mail is never included; Promotions only when asked, and then on its own.</summary>
    public static string Query(long after, bool promotions) => promotions
        ? $"in:inbox category:promotions after:{after} -from:me"
        : $"in:inbox after:{after} -category:promotions -category:social -from:me";

    public async Task<IReadOnlyList<GmailMessage>> RecentAsync(string refreshToken, DateTime since, int max, CancellationToken ct, bool promotions = false)
    {
        var access = Text(await TokenAsync(new() { ["refresh_token"] = refreshToken, ["grant_type"] = "refresh_token" }, ct), "access_token");
        var after = new DateTimeOffset(DateTime.SpecifyKind(since, DateTimeKind.Utc)).ToUnixTimeSeconds();
        var query = Uri.EscapeDataString(Query(after, promotions));
        var list = await GetAsync($"messages?maxResults={Math.Clamp(max, 1, 50)}&q={query}", access, ct);
        var found = new List<GmailMessage>();
        if (!list.TryGetProperty("messages", out var ids) || ids.ValueKind != JsonValueKind.Array) return found;
        foreach (var item in ids.EnumerateArray())
        {
            var id = Text(item, "id");
            if (id.Length == 0) continue;
            var message = await GetAsync($"messages/{Uri.EscapeDataString(id)}?format=full", access, ct);
            if (Read(id, message) is { } read) found.Add(read);
        }
        return found;
    }

    public async Task RevokeAsync(string refreshToken, CancellationToken ct)
    {
        try
        {
            using var response = await http.PostAsync("https://oauth2.googleapis.com/revoke", new FormUrlEncodedContent(new Dictionary<string, string> { ["token"] = refreshToken }), ct);
            if (!response.IsSuccessStatusCode) logger.LogWarning("Google answered {Status} when a Gmail permission was given up.", (int)response.StatusCode);
        }
        catch (HttpRequestException e)
        {
            logger.LogWarning("A Gmail permission could not be given up at Google: {Reason}", e.Message);
        }
    }

    public async Task<string> CreateDraftAsync(string refreshToken, DraftEmail draft, CancellationToken ct)
    {
        var access = Text(await TokenAsync(new() { ["refresh_token"] = refreshToken, ["grant_type"] = "refresh_token" }, ct), "access_token");
        var raw = Convert.ToBase64String(BusinessObjects.DraftMime.Build(draft)).Replace('+', '-').Replace('/', '_').TrimEnd('=');
        object message = draft.ThreadId is { Length: > 0 } thread ? new { raw, threadId = thread } : new { raw };
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Post, Api + "drafts") { Content = JsonContent.Create(new { message }) };
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", access);
            using var response = await http.SendAsync(request, ct);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("Gmail answered {Status} when a draft was made.", (int)response.StatusCode);
                throw new GmailException("The draft could not be put in Gmail.", reconnect: (int)response.StatusCode is 401 or 403);
            }
            var id = Text(await response.Content.ReadFromJsonAsync<JsonElement>(ct), "id");
            return id.Length > 0 ? id : throw new GmailException("Gmail did not say where the draft is.");
        }
        catch (Exception e) when (e is HttpRequestException or JsonException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            throw new GmailException("Gmail could not be reached.");
        }
    }

    /// <summary>One message as Gmail returns it, as an email to read. Null when it has no sender or no text.</summary>
    public static GmailMessage? Read(string id, JsonElement message)
    {
        if (!message.TryGetProperty("payload", out var payload)) return null;
        string Header(string name)
        {
            if (!payload.TryGetProperty("headers", out var headers) || headers.ValueKind != JsonValueKind.Array) return "";
            foreach (var h in headers.EnumerateArray()) if (string.Equals(Text(h, "name"), name, StringComparison.OrdinalIgnoreCase)) return Text(h, "value");
            return "";
        }
        var text = Part(payload, "text/plain");
        if (text.Trim().Length == 0)
        {
            var html = Part(payload, "text/html");
            if (html.Length > 0) text = RequirementRules.TextOfHtml(html);
        }
        var from = Header("From");
        if (from.Length == 0 || text.Trim().Length == 0) return null;
        var at = long.TryParse(Text(message, "internalDate"), out var ms) ? DateTimeOffset.FromUnixTimeMilliseconds(ms).UtcDateTime : DateTime.UtcNow;
        string? Or(string v) => v.Length > 0 ? v : null;
        return new GmailMessage(id, from, Header("Subject"), text, at) { ThreadId = Or(Text(message, "threadId")), MessageIdHeader = Or(Header("Message-ID")), ReplyTo = Or(Header("Reply-To")) };
    }

    // The first part of the wanted kind, looking inside multipart messages. Gmail gives a body in URL-safe base64.
    private static string Part(JsonElement part, string mimeType, int depth = 0)
    {
        if (depth > 8) return "";
        if (string.Equals(Text(part, "mimeType"), mimeType, StringComparison.OrdinalIgnoreCase) && part.TryGetProperty("body", out var body))
        {
            var data = Text(body, "data");
            if (data.Length > 0)
            {
                try
                {
                    var padded = data.Replace('-', '+').Replace('_', '/');
                    padded += new string('=', (4 - padded.Length % 4) % 4);
                    return Encoding.UTF8.GetString(Convert.FromBase64String(padded));
                }
                catch (FormatException) { return ""; }
            }
        }
        if (part.TryGetProperty("parts", out var parts) && parts.ValueKind == JsonValueKind.Array)
            foreach (var child in parts.EnumerateArray())
            {
                var found = Part(child, mimeType, depth + 1);
                if (found.Length > 0) return found;
            }
        return "";
    }

    private async Task<JsonElement> TokenAsync(Dictionary<string, string> form, CancellationToken ct)
    {
        form["client_id"] = _options.ClientId.Trim();
        form["client_secret"] = _options.ClientSecret.Trim();
        try
        {
            using var response = await http.PostAsync(TokenUrl, new FormUrlEncodedContent(form), ct);
            var json = await response.Content.ReadFromJsonAsync<JsonElement>(ct);
            if (response.IsSuccessStatusCode) return json;
            // "invalid_grant": the permission was withdrawn, or has expired (a test registration's lasts a week).
            var error = Text(json, "error");
            logger.LogWarning("Google refused a token request: {Status} {Error}", (int)response.StatusCode, error);
            throw new GmailException("Google did not accept the connection.", reconnect: error == "invalid_grant");
        }
        catch (Exception e) when (e is HttpRequestException or JsonException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            throw new GmailException("Google could not be reached.");
        }
    }

    private async Task<JsonElement> GetAsync(string path, string accessToken, CancellationToken ct)
    {
        try
        {
            using var request = new HttpRequestMessage(HttpMethod.Get, Api + path);
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
            using var response = await http.SendAsync(request, ct);
            if (!response.IsSuccessStatusCode)
            {
                logger.LogWarning("Gmail answered {Status}.", (int)response.StatusCode);
                throw new GmailException("Gmail could not be read.", reconnect: (int)response.StatusCode is 401 or 403);
            }
            return await response.Content.ReadFromJsonAsync<JsonElement>(ct);
        }
        catch (Exception e) when (e is HttpRequestException or JsonException or TaskCanceledException && !ct.IsCancellationRequested)
        {
            throw new GmailException("Gmail could not be reached.");
        }
    }

    private static string Text(JsonElement element, string name) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() ?? "" : "";
}
