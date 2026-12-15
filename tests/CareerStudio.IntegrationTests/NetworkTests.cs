using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using CareerStudio.Modules.Jobs.ExternalServices;

namespace CareerStudio.IntegrationTests;

/// <summary>Recruiters and networking (ADR 0051): contacts published on postings, the person's own list, messages and reminders.</summary>
public class NetworkTests(JobInventoryFactory factory) : IClassFixture<JobInventoryFactory>
{
    private const string Url = "/api/v1/network";

    private static BoardJob Posting(string id, string title, string description, string? country = "US", string? creator = null) =>
        new(id, null, title, "Austin, TX", country, false, "Engineering", "Full-time", null, description, $"https://careers.example/fabrikam/{id}/apply",
            $"https://careers.example/fabrikam/{id}", new DateTime(2026, 12, 10, 0, 0, 0, DateTimeKind.Utc)) { Creator = creator };

    /// <summary>A board read once, with contacts on its postings; answers the id of the US job that names a recruiter.</summary>
    private async Task<(string Company, string ApplyUrl)> ReadBoardAsync()
    {
        var owner = await factory.NewUserClientAsync();
        var board = $"fabrikam-{Guid.NewGuid():N}"[..20];
        var company = $"Fabrikam Robotics {board[9..]}";
        var added = await (await owner.PostAsJsonAsync($"{JobInventoryTests.Url}/employers", new { name = company, ats = "smartrecruiters", boardId = board })).ReadJsonAsync();
        var id = added["items"]!.AsArray().Single(e => e!["boardId"]!.GetValue<string>() == board)!["id"]!.GetValue<string>();
        Assert.Equal(HttpStatusCode.OK, (await owner.PutAsJsonAsync($"{JobInventoryTests.Url}/employers/{id}", new { enabled = true })).StatusCode);
        factory.Boards.Boards[$"smartrecruiters/{board}"] =
        [
            Posting($"{board}-1", "Robotics Software Engineer", "Build robot software in C++.\n\nRecruiter: Dana Lee\nQuestions: careers@fabrikam.example or privacy@fabrikam.example", creator: "Paige Pendleton (LctP/HRL)"),
            Posting($"{board}-2", "Controls Engineer", "Tune the arms.\nHiring Manager: Sam Ortiz"),
            // Outside the United States: whoever it names is not kept.
            Posting($"{board}-3", "Robotics Software Engineer", "Recruiter: Ana Kowalska", country: "PL", creator: "Ana Kowalska (HRL1-PL)"),
        ];
        await JobInventoryTests.ReadAsync(owner, id);
        return (company, $"https://careers.example/fabrikam/{board}-1/apply");
    }

    [Fact]
    public async Task Contacts_published_on_us_postings_are_kept_with_where_and_when_found_and_can_be_searched_and_saved()
    {
        var (company, applyUrl) = await ReadBoardAsync();
        var me = await factory.NewUserClientAsync();
        var found = await (await me.GetAsync($"{Url}/search?company={Uri.EscapeDataString(company)}")).ReadJsonAsync();
        var contacts = found["contacts"]!.AsArray().Select(c => c!).ToList();
        string? Name(JsonNode c) => c["name"]?.GetValue<string>();
        // Who posted it, a named recruiter, a named hiring manager and the team's mailbox; never the privacy address, never the Polish job's people.
        Assert.Contains(contacts, c => Name(c) == "Paige Pendleton" && c["kind"]!.GetValue<string>() == "job_contact" && c["title"]!.GetValue<string>() == "Posted this job");
        Assert.Contains(contacts, c => Name(c) == "Dana Lee" && c["kind"]!.GetValue<string>() == "job_contact");
        Assert.Contains(contacts, c => Name(c) == "Sam Ortiz" && c["kind"]!.GetValue<string>() == "hiring_manager");
        Assert.Contains(contacts, c => c["email"]?.GetValue<string>() == "careers@fabrikam.example" && c["kind"]!.GetValue<string>() == "company_recruiter" && Name(c) is null);
        Assert.DoesNotContain(contacts, c => c["email"]?.GetValue<string>() == "privacy@fabrikam.example");
        Assert.DoesNotContain(contacts, c => Name(c) == "Ana Kowalska");
        var dana = contacts.Single(c => Name(c) == "Dana Lee");
        Assert.Equal(applyUrl[..^"/apply".Length], dana["sourceUrl"]!.GetValue<string>());
        Assert.NotNull(dana["firstSeenAt"]);
        Assert.NotNull(dana["lastVerifiedAt"]);
        Assert.Equal(1, dana["openJobs"]!.GetValue<int>());
        // By role and place too, and LinkedIn searches to open: links only.
        var byRole = await (await me.GetAsync($"{Url}/search?company={Uri.EscapeDataString(company)}&role=Controls%20Engineer&location=Austin")).ReadJsonAsync();
        Assert.Equal(["Sam Ortiz"], byRole["contacts"]!.AsArray().Select(c => c!["name"]?.GetValue<string>()).Where(n => n is not null));
        Assert.All(byRole["search"]!.AsArray(), l => Assert.StartsWith("https://www.linkedin.com/search/results/people/?keywords=", l!["url"]!.GetValue<string>()));

        // Saved into the person's own list once, however often it is saved.
        var saved = await (await me.PostAsJsonAsync($"{Url}/contacts/save", new { contactId = dana["id"]!.GetValue<string>() })).ReadJsonAsync();
        Assert.Equal(("Dana Lee", company, "posting", "saved"), (saved["name"]!.GetValue<string>(), saved["company"]!.GetValue<string>(), saved["source"]!.GetValue<string>(), saved["stage"]!.GetValue<string>()));
        var again = await (await me.PostAsJsonAsync($"{Url}/contacts/save", new { contactId = dana["id"]!.GetValue<string>() })).ReadJsonAsync();
        Assert.Equal(saved["id"]!.GetValue<string>(), again["id"]!.GetValue<string>());
        Assert.Single((await (await me.GetAsync($"{Url}/contacts")).ReadJsonAsync())["items"]!.AsArray());
        // Shown as saved in a search; another person's list is their own.
        var after = await (await me.GetAsync($"{Url}/search?company={Uri.EscapeDataString(company)}")).ReadJsonAsync();
        Assert.Equal(saved["id"]!.GetValue<string>(), after["contacts"]!.AsArray().Single(c => c!["name"]?.GetValue<string>() == "Dana Lee")!["savedId"]!.GetValue<string>());
        var other = await factory.NewUserClientAsync();
        Assert.Empty((await (await other.GetAsync($"{Url}/contacts")).ReadJsonAsync())["items"]!.AsArray());
        await (await other.PutAsJsonAsync($"{Url}/contacts/{saved["id"]!.GetValue<string>()}", new { notes = "mine now" })).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task A_job_kept_from_a_listing_shows_the_contacts_named_on_it_apart_from_others_at_the_employer()
    {
        var (company, applyUrl) = await ReadBoardAsync();
        var me = await factory.NewUserClientAsync();
        var position = await (await me.PostAsJsonAsync(PositionHelpers.Url, new { title = "Robotics Software Engineer", clientName = company, description = PositionHelpers.Description, applyUrl, source = "the employer’s site" })).ReadJsonAsync();
        var id = position["id"]!.GetValue<string>();
        var recruiters = await (await me.GetAsync($"/api/v1/positions/{id}/recruiters")).ReadJsonAsync();
        var confirmed = recruiters["confirmed"]!.AsArray().Select(c => c!["name"]?.GetValue<string>() ?? c!["email"]!.GetValue<string>()).Order(StringComparer.Ordinal).ToList();
        Assert.Equal(["Dana Lee", "Paige Pendleton", "careers@fabrikam.example"], confirmed);
        Assert.Contains(recruiters["atCompany"]!.AsArray(), c => c!["name"]?.GetValue<string>() == "Sam Ortiz");
        Assert.Equal(3, recruiters["search"]!.AsArray().Count);

        // Saved from the job, it is tied to the job; and the job's search results say a contact is named on it.
        var dana = recruiters["confirmed"]!.AsArray().Single(c => c!["name"]?.GetValue<string>() == "Dana Lee")!;
        var saved = await (await me.PostAsJsonAsync($"{Url}/contacts/save", new { contactId = dana["id"]!.GetValue<string>(), positionId = id })).ReadJsonAsync();
        Assert.Equal(id, saved["jobs"]!.AsArray().Single()!["id"]!.GetValue<string>());
        Assert.Single((await (await me.GetAsync($"/api/v1/positions/{id}/recruiters")).ReadJsonAsync())["saved"]!.AsArray());
        var listing = (await (await me.GetAsync("/api/v1/job-search?keywords=Robotics%20Software%20Engineer&posted=all")).ReadJsonAsync())["items"]!.AsArray()
            .First(j => j!["fromEmployer"]!.GetValue<bool>() && j["applyUrl"]!.GetValue<string>() == applyUrl)!;
        Assert.Equal(3, listing["contacts"]!.GetValue<int>());

        // Someone else's job is not theirs to look into.
        var other = await factory.NewUserClientAsync();
        await (await other.GetAsync($"/api/v1/positions/{id}/recruiters")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
    }

    [Fact]
    public async Task Contacts_the_person_adds_are_checked_and_messages_reminders_and_where_it_stands_are_kept_for_them()
    {
        var me = await factory.NewUserClientAsync();
        var bad = await me.PostAsJsonAsync($"{Url}/contacts", new { name = " ", email = "not-an-address", profileUrl = "javascript:alert(1)", kind = "friend" });
        await bad.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        Assert.Equal(["email", "kind", "name", "profileUrl"], (await bad.ReadJsonAsync())["errors"]!.AsObject().Select(e => e.Key).Order());
        var http = await me.PostAsJsonAsync($"{Url}/contacts", new { name = "Priya Shah", profileUrl = "http://linkedin.example/in/priya" });
        await http.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");

        var added = await (await me.PostAsJsonAsync($"{Url}/contacts", new { name = "  Priya   Shah ", title = "Technical Recruiter", company = "Contoso Staffing", kind = "agency", email = "Priya@Contoso.example", profileUrl = "https://www.linkedin.com/in/priya-example" })).ReadJsonAsync();
        var id = added["id"]!.GetValue<string>();
        Assert.Equal(("Priya Shah", "priya@contoso.example", "agency", "manual"), (added["name"]!.GetValue<string>(), added["email"]!.GetValue<string>(), added["kind"]!.GetValue<string>(), added["source"]!.GetValue<string>()));

        var position = (await me.CreatePositionAsync("Backend Engineer", "Contoso Bank"))["id"]!.GetValue<string>();
        await (await me.PostAsJsonAsync($"{Url}/contacts/{id}/messages", new { kind = "spam" })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        // Without the AI agent (as in tests) each message is written plainly; a connection note fits LinkedIn's 300 characters.
        foreach (var kind in new[] { "connection", "message", "referral", "follow_up" })
        {
            var message = await (await me.PostAsJsonAsync($"{Url}/contacts/{id}/messages", new { kind, positionId = position })).ReadJsonAsync();
            Assert.Equal(("basic", kind, "Backend Engineer"), (message["method"]!.GetValue<string>(), message["kind"]!.GetValue<string>(), message["positionTitle"]!.GetValue<string>()));
            Assert.StartsWith("Hi Priya,", message["body"]!.GetValue<string>());
            if (kind == "connection")
            {
                Assert.True(message["body"]!.GetValue<string>().Length <= 300);
                Assert.Null(message["subject"]);
            }
            else Assert.NotNull(message["subject"]);
        }
        var contact = (await (await me.GetAsync($"{Url}/contacts")).ReadJsonAsync())["items"]!.AsArray().Single()!;
        Assert.Equal((4, position), (contact["messages"]!.GetValue<int>(), contact["jobs"]!.AsArray().Single()!["id"]!.GetValue<string>()));

        // Sent, then answered: where it stands follows.
        var first = (await (await me.GetAsync($"{Url}/messages?contactId={id}")).ReadJsonAsync())["items"]!.AsArray().Last()!;
        var sent = await (await me.PutAsJsonAsync($"{Url}/messages/{first["id"]!.GetValue<string>()}", new { sent = true })).ReadJsonAsync();
        Assert.NotNull(sent["sentAt"]);
        Assert.Equal("contacted", (await (await me.GetAsync($"{Url}/contacts")).ReadJsonAsync())["items"]!.AsArray().Single()!["stage"]!.GetValue<string>());
        await me.PutAsJsonAsync($"{Url}/messages/{first["id"]!.GetValue<string>()}", new { responded = true, responseNote = "Call on Friday" });
        Assert.Equal("replied", (await (await me.GetAsync($"{Url}/contacts")).ReadJsonAsync())["items"]!.AsArray().Single()!["stage"]!.GetValue<string>());

        // A Gmail draft needs Gmail connected; a connection note is never an email.
        var email = (await (await me.GetAsync($"{Url}/messages?contactId={id}")).ReadJsonAsync())["items"]!.AsArray().First(m => m!["kind"]!.GetValue<string>() == "follow_up")!;
        await (await me.PostAsync($"{Url}/messages/{email["id"]!.GetValue<string>()}/draft", null)).AssertProblemAsync(HttpStatusCode.Conflict, "gmail_not_ready");
        var note = (await (await me.GetAsync($"{Url}/messages?contactId={id}")).ReadJsonAsync())["items"]!.AsArray().First(m => m!["kind"]!.GetValue<string>() == "connection")!;
        await (await me.PostAsync($"{Url}/messages/{note["id"]!.GetValue<string>()}/draft", null)).AssertProblemAsync(HttpStatusCode.Conflict, "not_an_email");

        // Reminders: checked, listed by when they are due, and done.
        await (await me.PostAsJsonAsync($"{Url}/contacts/{id}/reminders", new { dueAt = DateTime.UtcNow.AddDays(-5), note = "" })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        var reminder = await (await me.PostAsJsonAsync($"{Url}/contacts/{id}/reminders", new { dueAt = DateTime.UtcNow.AddHours(2), note = "Follow up if no answer" })).ReadJsonAsync();
        var overview = await (await me.GetAsync(Url)).ReadJsonAsync();
        Assert.Equal((1, 1, 4), (overview["contacts"]!.GetValue<int>(), overview["remindersDue"]!.GetValue<int>(), overview["messagesThisMonth"]!.GetValue<int>()));
        // The month's limit is reported beside what is left, so the allowances card can say "X of N".
        Assert.Equal(30, overview["aiMessagesLimit"]!.GetValue<int>());
        await me.PutAsJsonAsync($"{Url}/reminders/{reminder["id"]!.GetValue<string>()}", new { done = true });
        Assert.Empty((await (await me.GetAsync($"{Url}/reminders")).ReadJsonAsync())["items"]!.AsArray());

        // Another person cannot see, change or write about this contact; deleting it takes its messages and reminders.
        var other = await factory.NewUserClientAsync();
        await (await other.PostAsJsonAsync($"{Url}/contacts/{id}/messages", new { kind = "message" })).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        Assert.Empty((await (await other.GetAsync($"{Url}/messages")).ReadJsonAsync())["items"]!.AsArray());
        Assert.Equal(HttpStatusCode.NoContent, (await me.DeleteAsync($"{Url}/contacts/{id}")).StatusCode);
        Assert.Empty((await (await me.GetAsync($"{Url}/messages")).ReadJsonAsync())["items"]!.AsArray());
        Assert.Equal(HttpStatusCode.Unauthorized, (await factory.CreateClient().GetAsync($"{Url}/contacts")).StatusCode);
    }
}
