using CareerStudio.Modules.Jobs.BusinessObjects;

namespace CareerStudio.UnitTests.Jobs;

public class ReplyRulesTests
{
    private static readonly ReplyFacts Facts = new("Lead Engineer", "Backend engineer with 10 years of experience.", ["Lead Engineer, Northwind (2022-03 to now)"],
        ["C#", "SQL Server"], ["C#", "Azure"], new ReplyDetails("US citizen", "Two weeks' notice", "Chicago; open to remote"), HasResume: true);

    [Fact]
    public void The_basic_reply_is_a_note_of_interest_built_only_from_what_is_known()
    {
        var reply = ReplyRules.Basic("Senior Backend Engineer", "Contoso Bank", Facts, "From: Priya <priya@agency.example>\nSubject: Senior Backend role at Contoso\n\nAre you interested?");
        Assert.Equal("Re: Senior Backend role at Contoso", reply.Subject);
        Assert.Contains("Senior Backend Engineer position with Contoso Bank", reply.Body);
        Assert.Contains("I currently work as a Lead Engineer, and my experience includes C# and SQL Server.", reply.Body);
        Assert.Contains("Work authorization: US citizen\nAvailability: Two weeks' notice\nLocation: Chicago; open to remote", reply.Body);
        Assert.Contains("My resume is attached.", reply.Body);
    }

    [Fact]
    public void Details_that_were_not_given_are_left_out_rather_than_filled_in()
    {
        var bare = new ReplyFacts(null, null, [], [], [], ReplyDetails.None, HasResume: false);
        var reply = ReplyRules.Basic("Architect", null, bare, null);
        Assert.Equal("Architect - application", reply.Subject);
        Assert.DoesNotContain("authorization", reply.Body, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("attached", reply.Body);
        Assert.DoesNotContain("experience includes", reply.Body);
    }

    [Fact]
    public void Finishing_adds_the_signature_lists_the_gaps_and_warns_about_figures_from_nowhere()
    {
        var raw = new RawReply("Re: Role\r\nBcc: someone@else.example", "Hi Priya,\n\nMy rate is [your expected rate] and I have 10 years of experience. I can start in 3 weeks.\n\nCall me [times you are free for a call].");
        var done = ReplyRules.Finish(raw, "Role", "Avery Example", "555-0100", "avery@example.com", ["Backend engineer with 10 years of experience.", "Are you free this week?"]);

        Assert.DoesNotContain("\n", done.Subject); // a subject cannot smuggle in another header
        Assert.EndsWith("Best regards,\nAvery Example\n555-0100 | avery@example.com", done.Body);
        Assert.Equal(["your expected rate", "times you are free for a call"], done.ToFill);
        var warning = Assert.Single(done.Warnings);
        Assert.Contains("this figure before sending: 3.", warning); // 10 is in what was given; 3 is not
    }

    [Fact]
    public void A_missing_name_becomes_a_gap_to_fill_and_an_empty_subject_gets_the_job_title()
    {
        var done = ReplyRules.Finish(new RawReply(" ", "Hello,\n\nI am interested."), "Architect", null, null, null, []);
        Assert.Equal("Architect - application", done.Subject);
        Assert.EndsWith("Best regards,\n[your name]", done.Body);
        Assert.Equal(["your name"], done.ToFill);
        Assert.Empty(done.Warnings);
    }

    [Fact]
    public void The_recipient_is_the_first_address_in_the_email_that_is_not_the_persons_own()
    {
        var email = "To: avery@example.com\nFrom: Priya Shah <Priya.Shah@agency.example>.\nCc: team@agency.example";
        Assert.Equal("Priya.Shah@agency.example", ReplyRules.Recipient(email, ["AVERY@example.com"]));
        Assert.Null(ReplyRules.Recipient("No address here", []));
        Assert.Null(ReplyRules.Recipient(null, []));
    }

    [Fact]
    public void The_agent_is_given_facts_but_never_a_name_or_contact_details()
    {
        var json = ReplyAgent.CandidateJson(Facts);
        Assert.Contains("\"work_authorization\":\"US citizen\"", json);
        Assert.Contains("\"resume_attached\":true", json);
        Assert.DoesNotContain("full_name", json);
        Assert.DoesNotContain("email", json);
        var empty = ReplyAgent.CandidateJson(new ReplyFacts(null, null, [], [], [], ReplyDetails.None, false));
        Assert.Equal("{\"resume_attached\":false}", empty);
    }

    [Fact]
    public void The_agent_is_given_the_work_itself_so_the_reply_can_show_the_fit()
    {
        var facts = Facts with { Work = [new ReplyWork("Lead Engineer, Northwind (2022-03 to now)", ["Rebuilt the payments ledger in C#, cutting processing time by 30%."])] };

        var json = ReplyAgent.CandidateJson(facts);

        Assert.Contains("\"work\":[{\"position\":\"Lead Engineer, Northwind (2022-03 to now)\",\"points\":[\"Rebuilt the payments ledger in C#, cutting processing time by 30%.\"]}]", json);
        // A figure from the person's own work may appear in the reply without a warning; one from nowhere may not.
        var finished = ReplyRules.Finish(new RawReply("Re: Role", "Hello,\n\nI cut processing time by 30% and led 40 engineers."), "Role", "Avery Example", null, null, ["", json]);
        Assert.Contains("40", Assert.Single(finished.Warnings));
        // The instructions ask for a reply built on that work, not a template.
        Assert.Contains("must not read like a template", ReplyAgent.Instructions);
    }

    [Fact]
    public void Work_authorization_from_the_profile_is_always_in_the_reply_and_never_made_up()
    {
        var written = new RawReply("Re: Role", "Hi Priya,\n\nThanks for thinking of me for the role.\n\nAt Northwind I rebuilt the ledger.\n\nGlad to talk on a call.");

        // Not mentioned: added in the person's own words, as a line of its own before the closing paragraph.
        var added = ReplyRules.WithWorkAuthorization(written, " H-1B, transfer needed ");
        Assert.Equal("Hi Priya,\n\nThanks for thinking of me for the role.\n\nAt Northwind I rebuilt the ledger.\n\nWork authorization: H-1B, transfer needed\n\nGlad to talk on a call.", added.Body);

        // Already said, in their words or the writer's: left as it is, not said twice.
        var said = written with { Body = written.Body!.Replace("At Northwind", "I am authorized to work in the US. At Northwind") };
        Assert.Same(said, ReplyRules.WithWorkAuthorization(said, "US citizen"));
        var quoted = written with { Body = written.Body + "\n\nI hold an h-1b, transfer needed." };
        Assert.Same(quoted, ReplyRules.WithWorkAuthorization(quoted, "H-1B, transfer needed"));

        // None in the profile: nothing is added.
        Assert.Same(written, ReplyRules.WithWorkAuthorization(written, null));
        Assert.Same(written, ReplyRules.WithWorkAuthorization(written, "  "));
        // The reply written without AI states it too.
        Assert.Contains("always state", ReplyAgent.Instructions);
    }
}
