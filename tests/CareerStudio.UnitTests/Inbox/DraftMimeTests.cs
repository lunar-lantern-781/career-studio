using System.Text;
using CareerStudio.Modules.Inbox.BusinessObjects;
using CareerStudio.Modules.Inbox.ExternalServices;
using CareerStudio.Modules.Inbox.Managers;
using CareerStudio.Modules.Jobs.DataObjects;

namespace CareerStudio.UnitTests.Inbox;

public class DraftMimeTests
{
    private static string Text(DraftEmail draft) => Encoding.ASCII.GetString(DraftMime.Build(draft));

    [Fact]
    public void A_reply_is_written_as_an_email_that_answers_theirs_with_the_resume_attached()
    {
        var mime = Text(new DraftEmail("Recruiting <jobs@contoso.example>", "Re: Opening: QA Lead", "Hello Dana,\nI am interested.\n", "t1", "<m1@contoso.example>",
            new DraftAttachment("Avery Example - QA Lead.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", [1, 2, 3, 4])));
        Assert.StartsWith("To: jobs@contoso.example\r\nSubject: Re: Opening: QA Lead\r\nIn-Reply-To: <m1@contoso.example>\r\nReferences: <m1@contoso.example>\r\nMIME-Version: 1.0\r\n", mime);
        Assert.Contains("Content-Type: multipart/mixed; boundary=", mime);
        Assert.Contains("Content-Type: text/plain; charset=utf-8", mime);
        Assert.Contains(Convert.ToBase64String(Encoding.UTF8.GetBytes("Hello Dana,\r\nI am interested.\r\n")), mime);
        Assert.Contains("Content-Disposition: attachment; filename=\"Avery Example - QA Lead.docx\"", mime);
        Assert.Contains(Convert.ToBase64String([1, 2, 3, 4]), mime);
        Assert.EndsWith("--\r\n", mime);
        // Without an attachment it is a plain message; without a message to answer there are no reply headers.
        var plain = Text(new DraftEmail("jobs@contoso.example", "Hello", "Body", null, null, null));
        Assert.DoesNotContain("multipart", plain);
        Assert.DoesNotContain("In-Reply-To", plain);
    }

    [Fact]
    public void Nothing_from_their_email_can_start_a_header_of_its_own()
    {
        // A subject, an address and a message id with line breaks in them: no new header, no extra recipient.
        var mime = Text(new DraftEmail("jobs@contoso.example", "Hello\r\nBcc: thief@evil.example", "Body", null, "<m1@x.example>\r\nBcc: thief@evil.example", null));
        var head = mime[..mime.IndexOf("\r\n\r\n", StringComparison.Ordinal)];
        Assert.DoesNotContain("\r\nBcc:", head);
        Assert.Contains("Subject: Hello Bcc: thief@evil.example\r\n", head);
        Assert.DoesNotContain("In-Reply-To", head); // not a message id any more, so it is left out
        Assert.Equal(5, head.Split("\r\n").Length); // To, Subject, MIME-Version, and the two of the text part

        foreach (var bad in new[] { "", null, "not an address", "a@b", "jobs@contoso.example, thief@evil.example", "jobs@contoso.example\r\nBcc: thief@evil.example", "<jobs@contoso.example> <x@y.example>extra" })
            if (DraftMime.Address(bad) is { } taken) Assert.Matches(@"^[^\s,<>]+@[^\s,<>]+$", taken);
        Assert.Null(DraftMime.Address("jobs@contoso.example, thief@evil.example"));
        Assert.Null(DraftMime.Address("not an address"));
        Assert.Equal("jobs@contoso.example", DraftMime.Address("  \"Dana, Lee\" <jobs@contoso.example> "));
        Assert.Throws<ArgumentException>(() => DraftMime.Build(new DraftEmail("nobody", "s", "b", null, null, null)));

        // A file name and type from elsewhere cannot break out of their headers either.
        var odd = Text(new DraftEmail("jobs@contoso.example", "s", "b", null, null, new DraftAttachment("a\"\r\nX-Evil: 1.docx", "text/plain\r\nX-Evil: 1", [1])));
        Assert.DoesNotContain("\r\nX-Evil:", odd);
        Assert.Contains("Content-Type: application/octet-stream; name=", odd);
    }

    [Fact]
    public void A_subject_outside_plain_ascii_is_encoded_without_cutting_a_character_in_half()
    {
        var subject = "Re: Développeur .NET confirmé — Montréal, poste à pourvoir immédiatement chez notre client";
        var mime = Text(new DraftEmail("jobs@contoso.example", subject, "b", null, null, null));
        var line = mime[(mime.IndexOf("Subject: ", StringComparison.Ordinal) + 9)..mime.IndexOf("\r\nMIME-Version", StringComparison.Ordinal)];
        var decoded = string.Concat(line.Split("\r\n ").Select(p => Encoding.UTF8.GetString(Convert.FromBase64String(p["=?utf-8?B?".Length..^2]))));
        Assert.Equal(subject, decoded);
        Assert.All(line.Split("\r\n "), p => Assert.True(p.Length <= 75));
    }

    [Fact]
    public void Only_changes_that_say_nothing_new_about_the_person_are_used_without_asking()
    {
        TailoringChangeDto C(string id, string type, bool forNew = false) => new(id, type, "", "", "", "", null) { ForNewPoints = forNew };
        var safe = MailPrepManager.SafeChanges([C("1", "rewrite_bullet"), C("2", "rewrite_summary"), C("3", "reorder_skills"), C("4", "add_bullet"), C("5", "suggest_skill"), C("6", "remove_bullet"), C("7", "remove_bullet", forNew: true), C("8", "add_skill")]);
        Assert.Equal(["1", "2", "3", "6", "8"], safe);
        Assert.Empty(MailPrepManager.SafeChanges([C("4", "add_bullet"), C("7", "remove_bullet", forNew: true)]));
    }

    [Fact]
    public void The_address_is_read_with_a_mail_address_parser_so_a_display_name_that_looks_like_an_address_is_only_a_name()
    {
        Assert.Equal("evil@attacker.example", DraftMime.Address("\"<dana@fabrikam.example>\" <evil@attacker.example>"));
        Assert.Equal(["a@fabrikam.example", "b@attacker.example"], DraftMime.Addresses("A <a@fabrikam.example>, b@attacker.example"));
        Assert.Null(DraftMime.Address("a@fabrikam.example, b@attacker.example")); // several: none is taken
        Assert.Empty(DraftMime.Addresses("a@fabrikam.example, not an address"));
        Assert.Empty(DraftMime.Addresses("d\u0430na@fabrikam.example")); // a Cyrillic letter in the name
        Assert.Empty(DraftMime.Addresses(null));
    }
}
