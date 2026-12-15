using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Network.BusinessObjects;

namespace CareerStudio.UnitTests.Network;

public class ContactRulesTests
{
    [Fact]
    public void A_posting_gives_only_the_contacts_it_publishes()
    {
        var found = ContactRules.FromPosting("""
            About the role...
            Recruiter: Dana Lee
            - Hiring Manager – Sam J. Ortiz
            Contact: Benefits Team
            Questions? careers@fabrikam.example, dana.lee@fabrikam.example, noreply@fabrikam.example or privacy@fabrikam.example.
            Logo: banner@2x.png
            """, "PAIGE PENDLETON (LctP/HRL)");
        Assert.Contains(found, c => c.Name == "Paige Pendleton" && c.Title == "Posted this job");
        Assert.Contains(found, c => c.Name == "Dana Lee" && c.Kind == "job_contact");
        Assert.Contains(found, c => c.Name == "Sam J. Ortiz" && c.Kind == "hiring_manager");
        Assert.Contains(found, c => c.Email == "careers@fabrikam.example" && c.Kind == "company_recruiter" && c.Name is null);
        Assert.Contains(found, c => c.Email == "dana.lee@fabrikam.example" && c.Kind == "job_contact");
        // A team that is not a person, a no-reply or privacy address, and anything else are never contacts.
        Assert.DoesNotContain(found, c => c.Name == "Benefits Team" || c.Email is "noreply@fabrikam.example" or "privacy@fabrikam.example" || c.Email?.EndsWith(".png") == true);
        Assert.True(found.Count <= 5);
    }

    [Theory]
    [InlineData("Paige Pendleton (LctP/HRL)", "Paige Pendleton")]
    [InlineData("EDNA GUADALUPE GONZALEZ (C/HRR-TAC-MX)", "Edna Guadalupe Gonzalez")]
    [InlineData("  Dana   Lee ", "Dana Lee")]
    [InlineData("Madonna", null)]
    [InlineData("Recruiting Team 2026", null)]
    [InlineData("", null)]
    public void A_name_is_two_to_four_words_of_letters(string given, string? expected) => Assert.Equal(expected, ContactRules.PersonName(given));

    [Fact]
    public void One_contact_at_one_employer_has_one_key()
    {
        Assert.Equal(ContactRules.Key("Fabrikam, Inc.", "Dana Lee", null), ContactRules.Key("fabrikam", "dana  lee", null));
        Assert.NotEqual(ContactRules.Key("Fabrikam", "Dana Lee", null), ContactRules.Key("Contoso", "Dana Lee", null));
        Assert.NotEqual(ContactRules.Key("Fabrikam", null, "careers@fabrikam.example"), ContactRules.Key("Fabrikam", null, "jobs@fabrikam.example"));
    }

    [Fact]
    public void A_linkedin_search_is_only_a_link_with_the_words_in_it()
    {
        var url = ContactRules.LinkedInSearch("Contoso & Co", "Backend Engineer", "Austin, TX");
        Assert.Equal("https://www.linkedin.com/search/results/people/?keywords=recruiter%20Backend%20Engineer%20Contoso%20%26%20Co%20Austin", url);
        Assert.DoesNotContain("Remote", ContactRules.LinkedInSearch("Contoso", null, "Remote - US"));
    }

    [Theory]
    [InlineData("Priya@Contoso.example", "priya@contoso.example")]
    [InlineData("priya at contoso", null)]
    [InlineData("a@b.c", null)]
    public void An_email_is_kept_only_in_its_ordinary_shape(string given, string? expected) => Assert.Equal(expected, ContactRules.CleanEmail(given));

    [Theory]
    [InlineData("https://www.linkedin.com/in/priya", "https://www.linkedin.com/in/priya")]
    [InlineData("http://www.linkedin.com/in/priya", null)]
    [InlineData("javascript:alert(1)", null)]
    public void A_profile_address_is_https_only(string given, string? expected) => Assert.Equal(expected, ContactRules.CleanUrl(given));

    [Fact]
    public void A_connection_note_fits_linkedin_and_its_figures_are_checked()
    {
        var long_ = string.Join(" ", Enumerable.Repeat("I rebuilt the claims pipeline at Northwind and cut the daily report to forty minutes.", 6));
        var note = OutreachAgent.FinishConnection(new RawReply(null, "Hi Dana,\n\n" + long_ + " It took 7 months."), ["Northwind claims pipeline"]);
        Assert.True(note.Body.Length <= 300);
        Assert.EndsWith(".", note.Body);
        Assert.DoesNotContain("\n", note.Body);
        var invented = OutreachAgent.FinishConnection(new RawReply(null, "Hi Dana, I led a team of 12 engineers."), ["no figures here"]);
        Assert.Contains(invented.Warnings, w => w.Contains("12"));
    }
}
