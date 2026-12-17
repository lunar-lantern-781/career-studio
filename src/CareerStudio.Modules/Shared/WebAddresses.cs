namespace CareerStudio.Modules.Shared;

/// <summary>
/// The one rule for a web link a person types: an ordinary http or https address, nothing else. These links are only
/// shown to people and the server must never fetch one (no link preview). IP addresses and names without a dot are refused,
/// and international names are stored in punycode so a look-alike cannot pass for another site.
/// </summary>
public static class WebAddresses
{
    public const int MaxLength = 400;

    /// <summary>
    /// Returns the tidy address, null when nothing was given, or an error in words. A bare "github.com/avery" becomes
    /// https. <c>javascript:</c>, <c>data:</c>, <c>file:</c>, <c>mailto:</c>, addresses with a user name or password,
    /// hosts without a dot and over-long text are refused. <paramref name="onlyHost"/> (e.g. "github.com") limits the site.
    /// </summary>
    public static (string? Value, string? Error) Normalize(string? value, string label, string? onlyHost = null, int max = MaxLength, bool requireScheme = false)
    {
        var text = (value ?? "").Trim();
        if (text.Length == 0) return (null, null);
        var bad = $"{label} must be a web address starting with http:// or https://" + (onlyHost is null ? "." : $" on {onlyHost}.");
        if (requireScheme && !text.StartsWith("http://", StringComparison.OrdinalIgnoreCase) && !text.StartsWith("https://", StringComparison.OrdinalIgnoreCase)) return (null, bad);
        if (text.Length > max) return (null, $"{label} must be {max} characters or fewer.");
        if (!text.Contains("://", StringComparison.Ordinal) && text.Contains('.') && !text.Contains(' ') && !text.Contains(':'))
            text = "https://" + text;
        if (!Uri.TryCreate(text, UriKind.Absolute, out var uri) || uri.Scheme is not ("https" or "http")
            || uri.HostNameType is not UriHostNameType.Dns || !uri.IdnHost.Contains('.') || uri.UserInfo.Length > 0) return (null, bad);
        // An international name is kept in its punycode form (xn--...), so what is stored shows what it really is.
        var address = new UriBuilder(uri) { Host = uri.IdnHost }.Uri.AbsoluteUri;
        if (address.Length > max) return (null, $"{label} must be {max} characters or fewer.");
        if (onlyHost is not null && uri.IdnHost != onlyHost && !uri.IdnHost.EndsWith("." + onlyHost, StringComparison.OrdinalIgnoreCase)) return (null, bad);
        return (address, null);
    }
}
