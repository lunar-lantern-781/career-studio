using System.Net;
using CareerStudio.Modules.Identity.ExternalServices;
using CareerStudio.Modules.Inbox.DataObjects;

namespace CareerStudio.Modules.Inbox.BusinessObjects;

/// <summary>
/// The morning email: the job requirements found since the last one, each with who sent it and a link to it.
/// Everything shown from an email is other people's text and is escaped. It goes only to the account's own address.
/// </summary>
public static class MailDigest
{
    public const int MaxListed = 12;

    public static string Link(string publicUrl) => $"{publicUrl.TrimEnd('/')}/job-emails";

    public static EmailMessage Build(string to, string publicUrl, IReadOnlyList<JobLead> leads, IReadOnlyDictionary<Guid, IReadOnlyList<string>> skills)
    {
        var count = leads.Count;
        var subject = count == 1 ? "1 new job requirement in your email" : $"{count} new job requirements in your email";
        var link = Link(publicUrl);
        var listed = leads.Take(MaxListed).ToList();
        string Place(JobLead l) => string.Join(" · ", new[] { l.Company, l.Location }.Where(v => !string.IsNullOrWhiteSpace(v)));
        string From(JobLead l) => l.FromName.Length > 0 ? l.FromName : l.FromAddress;
        string Skills(JobLead l) => skills.TryGetValue(l.Id, out var s) && s.Count > 0 ? $"Names your skills: {string.Join(", ", s)}" : "";

        var text = $"Career Studio found {(count == 1 ? "1 new job requirement" : $"{count} new job requirements")} in your email.\n\n"
            + string.Join("\n\n", listed.Select(l => string.Join("\n", new[] { l.Title, Place(l), $"From {From(l)}", Skills(l) }.Where(v => v.Length > 0))))
            + (count > listed.Count ? $"\n\nAnd {count - listed.Count} more." : "")
            + $"\n\nSee them and tailor your resume:\n{link}\n\nYou get this email because the morning email is switched on. Switch it off on the same page.\n\nCareer Studio";

        var href = WebUtility.HtmlEncode(link);
        string E(string v) => WebUtility.HtmlEncode(v);
        var rows = string.Join("", listed.Select(l => $"""
            <tr><td style="padding:12px 0;border-top:1px solid #e5e7ef">
              <div style="font-weight:600;font-size:16px">{E(l.Title)}</div>
              {(Place(l).Length > 0 ? $"<div style=\"color:#3b4252\">{E(Place(l))}</div>" : "")}
              <div style="font-size:14px;color:#5b6272">From {E(From(l))}</div>
              {(Skills(l).Length > 0 ? $"<div style=\"font-size:14px;color:#5b6272\">{E(Skills(l))}</div>" : "")}
            </td></tr>
            """));
        var html = $"""
            <div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;font-size:16px;line-height:1.5;color:#1f2430;max-width:560px">
              <p>Career Studio found {(count == 1 ? "1 new job requirement" : $"{count} new job requirements")} in your email.</p>
              <table role="presentation" style="width:100%;border-collapse:collapse">{rows}</table>
              {(count > listed.Count ? $"<p style=\"font-size:14px;color:#5b6272\">And {count - listed.Count} more.</p>" : "")}
              <p><a href="{href}" style="display:inline-block;padding:10px 18px;border-radius:8px;background:#4f46e5;color:#ffffff;text-decoration:none;font-weight:600">See them and tailor your resume</a></p>
              <p style="font-size:14px;color:#5b6272">You get this email because the morning email is switched on. Switch it off on the same page.</p>
              <p style="font-size:14px;color:#5b6272">Career Studio</p>
            </div>
            """;
        return new EmailMessage(to, subject, text, html);
    }
}
