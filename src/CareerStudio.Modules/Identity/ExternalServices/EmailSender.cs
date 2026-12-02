using System.Net.Http.Json;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Identity.ExternalServices;

public sealed record EmailMessage(string To, string Subject, string TextBody, string HtmlBody);

public interface IEmailSender
{
    /// <summary>False when no email service is set up: nothing can be sent, and nothing may depend on email.</summary>
    bool IsConfigured { get; }

    /// <summary>Sends one email. Returns false when it could not be sent; never throws for a delivery problem.</summary>
    Task<bool> SendAsync(EmailMessage message, CancellationToken ct);
}

public sealed class EmailOptions
{
    public string FromAddress { get; set; } = "";
    public string FromName { get; set; } = "Career Studio";
    /// <summary>The address people open the app at; links in emails start with it.</summary>
    public string PublicUrl { get; set; } = "";
}

/// <summary>Section <c>ZeptoMail</c>. The key is a secret: user-secrets or a vault, never a settings file.</summary>
public sealed class ZeptoMailOptions
{
    /// <summary>The Mail Agent's Send Mail token, with or without its "Zoho-enczapikey " prefix.</summary>
    public string? ApiKey { get; set; }
    /// <summary>The account's data centre: api.zeptomail.com (global), .in or .eu.</summary>
    public string BaseUrl { get; set; } = "https://api.zeptomail.com/";
}

/// <summary>
/// Sends through ZeptoMail's email API. Open and click tracking are off. There are no automatic retries: a
/// retried request could deliver the same email twice, and every email here can be asked for again.
/// Logs never hold the recipient's address or the email's text, which carries a one-time link.
/// </summary>
public sealed class ZeptoMailSender(HttpClient http, IOptions<ZeptoMailOptions> zepto, IOptions<EmailOptions> email, ILogger<ZeptoMailSender> logger) : IEmailSender
{
    private readonly string _key = zepto.Value.ApiKey?.Trim() ?? "";

    public bool IsConfigured => _key.Length > 0 && _key != "not-configured" && email.Value.FromAddress.Length > 0 && email.Value.PublicUrl.Length > 0;

    public async Task<bool> SendAsync(EmailMessage message, CancellationToken ct)
    {
        if (!IsConfigured)
        {
            logger.LogWarning("Email not sent, no email service is configured: {Subject}", message.Subject);
            return false;
        }

        using var request = new HttpRequestMessage(HttpMethod.Post, new Uri(new Uri(zepto.Value.BaseUrl), "v1.1/email"))
        {
            Content = JsonContent.Create(new
            {
                from = new { address = email.Value.FromAddress, name = email.Value.FromName },
                to = new[] { new { email_address = new { address = message.To } } },
                subject = message.Subject,
                htmlbody = message.HtmlBody,
                textbody = message.TextBody,
                track_clicks = false,
                track_opens = false,
            }),
        };
        request.Headers.TryAddWithoutValidation("Authorization", _key.StartsWith("Zoho-enczapikey ", StringComparison.Ordinal) ? _key : $"Zoho-enczapikey {_key}");
        request.Headers.Accept.ParseAdd("application/json");

        try
        {
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(15));
            using var response = await http.SendAsync(request, timeout.Token);
            if (response.IsSuccessStatusCode) return true;
            // The provider's answer may repeat the recipient's address, so only its status is logged.
            logger.LogError("The email service refused an email ({Subject}): HTTP {Status}", message.Subject, (int)response.StatusCode);
            return false;
        }
        catch (Exception e) when (e is HttpRequestException or OperationCanceledException && !ct.IsCancellationRequested)
        {
            logger.LogError("The email service could not be reached ({Subject}): {Reason}", message.Subject, e.GetType().Name);
            return false;
        }
    }
}
