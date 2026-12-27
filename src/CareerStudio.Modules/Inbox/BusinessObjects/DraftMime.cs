using System.Net.Mail;
using System.Text;
using System.Text.RegularExpressions;
using CareerStudio.Modules.Inbox.ExternalServices;

namespace CareerStudio.Modules.Inbox.BusinessObjects;

/// <summary>
/// Writes a reply as an email message (RFC 5322 with MIME), for Gmail to keep as a draft. The recipient and the
/// subject come from someone else's email, so nothing from them can start a new header line: line breaks are
/// removed, an address must look like one, and words outside plain ASCII are encoded.
/// </summary>
public static partial class DraftMime
{
    public static byte[] Build(DraftEmail draft)
    {
        var to = Address(draft.To) ?? throw new ArgumentException("The reply has nobody to go to.", nameof(draft));
        var head = new StringBuilder();
        head.Append("To: ").Append(to).Append("\r\n");
        head.Append("Subject: ").Append(Word(OneLine(draft.Subject))).Append("\r\n");
        if (MessageId(draft.InReplyTo) is { } id) head.Append("In-Reply-To: ").Append(id).Append("\r\n").Append("References: ").Append(id).Append("\r\n");
        head.Append("MIME-Version: 1.0\r\n");

        var text = "Content-Type: text/plain; charset=utf-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" + Lines(Encoding.UTF8.GetBytes(draft.Body.ReplaceLineEndings("\r\n")));
        if (draft.Attachment is not { } file) return Encoding.ASCII.GetBytes(head + text);

        var boundary = "cs-" + Guid.NewGuid().ToString("N");
        var name = FileName(file.FileName);
        var type = ContentType().IsMatch(file.ContentType) ? file.ContentType : "application/octet-stream";
        var body = new StringBuilder(head.ToString());
        body.Append("Content-Type: multipart/mixed; boundary=\"").Append(boundary).Append("\"\r\n\r\n");
        body.Append("--").Append(boundary).Append("\r\n").Append(text).Append("\r\n");
        body.Append("--").Append(boundary).Append("\r\n");
        body.Append("Content-Type: ").Append(type).Append("; name=\"").Append(name).Append("\"\r\n");
        body.Append("Content-Disposition: attachment; filename=\"").Append(name).Append("\"\r\n");
        body.Append("Content-Transfer-Encoding: base64\r\n\r\n").Append(Lines(file.Bytes)).Append("\r\n");
        body.Append("--").Append(boundary).Append("--\r\n");
        return Encoding.ASCII.GetBytes(body.ToString());
    }

    /// <summary>The address in "Name &lt;a@b&gt;" or a bare one; null for anything that is not exactly one plain address (several, or unreadable).</summary>
    public static string? Address(string? value) => Addresses(value) is [var one] ? one : null;

    /// <summary>
    /// Every address in a header value, read with the framework's mail address parser (so a display name that looks like an address is a
    /// name, not the address). Empty when any part cannot be read or does not look like a plain address.
    /// </summary>
    public static IReadOnlyList<string> Addresses(string? value)
    {
        // A line break or a NUL inside the value is never part of an address: nothing is taken from it.
        if (value is null || value.AsSpan().IndexOfAny('\r', '\n', '\0') >= 0) return [];
        var text = OneLine(value);
        if (text.Length == 0) return [];
        try
        {
            var found = new MailAddressCollection();
            found.Add(text);
            var list = found.Select(a => a.Address.Trim()).ToList();
            return list.Count > 0 && list.All(a => Plain().IsMatch(a)) ? list : [];
        }
        catch (FormatException) { return []; }
    }

    // A Message-ID as it appears in a header: "<something@somewhere>", and nothing else.
    private static string? MessageId(string? value) => OneLine(value) is var v && Id().IsMatch(v) ? v : null;

    private static string OneLine(string? value) => Breaks().Replace(value ?? "", " ").Trim();

    // A header value in plain ASCII goes as it is; otherwise as an "encoded word" (RFC 2047), in pieces short enough for a header.
    private static string Word(string value)
    {
        if (value.All(c => c is >= ' ' and <= '~')) return value;
        var bytes = Encoding.UTF8.GetBytes(value);
        var pieces = new List<string>();
        for (var at = 0; at < bytes.Length;)
        {
            var take = Math.Min(42, bytes.Length - at);
            // Do not cut a character in half: step back off any continuation byte.
            while (take > 1 && at + take < bytes.Length && (bytes[at + take] & 0xC0) == 0x80) take--;
            pieces.Add("=?utf-8?B?" + Convert.ToBase64String(bytes, at, take) + "?=");
            at += take;
        }
        return string.Join("\r\n ", pieces);
    }

    private static string FileName(string value)
    {
        var name = Unsafe().Replace(OneLine(value), "_");
        return name.Length is > 0 and <= 120 ? name : "resume.docx";
    }

    // Base64 in lines of 76 characters, as mail expects.
    private static string Lines(byte[] bytes) => Convert.ToBase64String(bytes, Base64FormattingOptions.InsertLineBreaks);

    [GeneratedRegex(@"[\r\n\t\0]+")] private static partial Regex Breaks();
    [GeneratedRegex(@"^[A-Za-z0-9._%+\-]{1,64}@[A-Za-z0-9.\-]{1,255}\.[A-Za-z]{2,}$")] private static partial Regex Plain();
    [GeneratedRegex(@"^<[^<>\s]{1,480}>$")] private static partial Regex Id();
    [GeneratedRegex(@"[^A-Za-z0-9 ._\-()]")] private static partial Regex Unsafe();
    [GeneratedRegex(@"^[A-Za-z0-9.+\-]+/[A-Za-z0-9.+\-]+$")] private static partial Regex ContentType();
}
