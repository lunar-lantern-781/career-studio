using System.Net;
using CareerStudio.Modules.Identity.ExternalServices;

namespace CareerStudio.Modules.Identity.BusinessObjects;

/// <summary>
/// The two emails the app sends. Plain on purpose: one sentence, one link, how long it lasts, and what to do
/// if the person did not ask for it. The link's secret is in the part after "#", which browsers do not send
/// to servers, so it stays out of access logs.
/// </summary>
public static class AccountEmails
{
    public const int VerifyDays = 3;
    public const int ResetMinutes = 60;

    public static string VerifyLink(string publicUrl, string token) => $"{publicUrl.TrimEnd('/')}/verify-email#token={token}";
    public static string ResetLink(string publicUrl, string token) => $"{publicUrl.TrimEnd('/')}/reset-password#token={token}";

    public static EmailMessage Verify(string to, string publicUrl, string token) => Build(to,
        "Confirm your email address for Career Studio",
        "Confirm that this is your email address to finish setting up your Career Studio account.",
        "Confirm email address", VerifyLink(publicUrl, token),
        $"The link works for {VerifyDays} days. If you did not create a Career Studio account, ignore this email: nothing happens without the link.");

    public static string SignupLink(string publicUrl, string token) => $"{publicUrl.TrimEnd('/')}/complete-signup#token={token}";

    public static EmailMessage Signup(string to, string firstName, string publicUrl, string token) => Build(to,
        "Finish creating your Career Studio account",
        $"Hello {firstName}, confirm that this is your email address and choose a password to finish creating your Career Studio account.",
        "Choose a password", SignupLink(publicUrl, token),
        $"The link works for {VerifyDays} days. If you did not ask for a Career Studio account, ignore this email: without the link no account is made and what was entered is deleted.");

    /// <summary>To the owner of an address that already has an account, when someone tries to create one with it.</summary>
    public static EmailMessage AlreadyHaveAccount(string to, string publicUrl) => Build(to,
        "You already have a Career Studio account",
        "Someone tried to create a Career Studio account with this email address, which already has one. If that was you, sign in instead.",
        "Sign in", $"{publicUrl.TrimEnd('/')}/signin",
        "If you have forgotten your password, choose \"Forgot your password?\" on that page. If this was not you, nothing has changed and you need do nothing.");

    public static EmailMessage Reset(string to, string publicUrl, string token) => Build(to,
        "Set a new Career Studio password",
        "Someone asked to set a new password for the Career Studio account with this email address.",
        "Set a new password", ResetLink(publicUrl, token),
        $"The link works for {ResetMinutes} minutes and only once. If you did not ask for this, ignore this email: your password stays as it is.");

    private static EmailMessage Build(string to, string subject, string lead, string action, string link, string note)
    {
        var text = $"{lead}\n\n{action}:\n{link}\n\n{note}\n\nCareer Studio";
        var href = WebUtility.HtmlEncode(link);
        var html = $"""
            <div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#1f2430;max-width:520px">
              <p>{WebUtility.HtmlEncode(lead)}</p>
              <p><a href="{href}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:600">{WebUtility.HtmlEncode(action)}</a></p>
              <p style="font-size:14px;color:#5b6272">Or copy this address into your browser:<br><a href="{href}" style="color:#4f46e5;word-break:break-all">{href}</a></p>
              <p style="font-size:14px;color:#5b6272">{WebUtility.HtmlEncode(note)}</p>
              <p style="font-size:14px;color:#5b6272">Career Studio</p>
            </div>
            """;
        return new EmailMessage(to, subject, text, html);
    }
}
