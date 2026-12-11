using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace CareerStudio.IntegrationTests;

public class PortfolioTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string Url = "/api/v1/portfolio";
    private static string Slug() => "avery-" + Guid.NewGuid().ToString("N")[..10];
    private static object Content(string name = "Avery Example", string about = "Backend engineer who builds payment systems.") => new
    {
        name, headline = "Senior Backend Engineer", location = "Springfield, IL", about,
        email = "avery@example.com", showEmail = false,
        links = new[] { new { label = "GitHub", url = "github.com/avery-example" } },
        skills = new[] { "C#", "SQL Server" },
        projects = new object[] { new { name = "Ledger", description = "Rebuilt the payments ledger.", url = "", technologies = new[] { "C#" }, shown = true }, new { name = "Private thing", description = "Not for show.", url = "", technologies = Array.Empty<string>(), shown = false } },
        experience = new[] { new { title = "Lead Engineer", organisation = "Northwind", period = "2022 – Present", summary = "", points = new[] { "Rebuilt the ledger." }, shown = true } },
        education = Array.Empty<object>(),
    };

    [Fact]
    public async Task A_portfolio_starts_from_the_resume_is_saved_and_is_public_only_while_published()
    {
        var client = await factory.NewUserClientAsync();
        var visitor = factory.CreateClient();
        await client.SetSkillsAsync("C#", "SQL Server");
        await client.SetBaseResumeAsync();

        // Nothing saved yet: a suggestion from the resume and profile.
        var start = await (await client.GetAsync(Url)).ReadJsonAsync();
        Assert.Equal((false, true, false), (start["exists"]!.GetValue<bool>(), start["fromResume"]!.GetValue<bool>(), start["published"]!.GetValue<bool>()));
        Assert.Null(start["url"]);
        Assert.Contains("C#", start["content"]!["skills"]!.AsArray().Select(s => s!.GetValue<string>()));
        Assert.False(start["content"]!["showEmail"]!.GetValue<bool>());
        Assert.Equal(["classic", "modern", "minimal", "interactive"], start["designs"]!.AsArray().Select(d => d!.GetValue<string>()));

        var slug = Slug();
        var saved = await (await client.PutAsJsonAsync(Url, new { slug, design = "modern", content = Content() })).ReadJsonAsync();
        Assert.Equal((true, false, $"/p/{slug}", false), (saved["exists"]!.GetValue<bool>(), saved["fromResume"]!.GetValue<bool>(), saved["url"]!.GetValue<string>(), saved["published"]!.GetValue<bool>()));
        Assert.Equal("https://github.com/avery-example", saved["content"]!["links"]![0]!["url"]!.GetValue<string>());

        // Saved is not published: to anyone else it does not exist.
        await (await visitor.GetAsync($"/api/v1/public/portfolios/{slug}")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");

        var published = await (await client.PostAsJsonAsync($"{Url}/publish", new { published = true })).ReadJsonAsync();
        Assert.True(published["published"]!.GetValue<bool>());
        Assert.NotNull(published["publishedAt"]);

        // Now anyone can read it, without signing in: what was chosen to be shown, and nothing about the account.
        var response = await visitor.GetAsync($"/api/v1/public/portfolios/{slug.ToUpperInvariant()}");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var page = await response.ReadJsonAsync();
        Assert.Equal(("Avery Example", "modern", false), (page["content"]!["name"]!.GetValue<string>(), page["design"]!.GetValue<string>(), page["searchable"]!.GetValue<bool>()));
        Assert.Equal("", page["content"]!["email"]!.GetValue<string>());
        Assert.Equal(["Ledger"], page["content"]!["projects"]!.AsArray().Select(p => p!["name"]!.GetValue<string>()));
        var text = page.ToJsonString();
        Assert.DoesNotContain("avery@example.com", text);
        Assert.DoesNotContain("Private thing", text);
        Assert.DoesNotContain("userId", text, StringComparison.OrdinalIgnoreCase);

        // The email address appears only when the person says to show it.
        await client.PutAsJsonAsync(Url, new { slug, design = "classic", searchable = true, content = new { name = "Avery Example", email = "avery@example.com", showEmail = true } });
        page = await (await visitor.GetAsync($"/api/v1/public/portfolios/{slug}")).ReadJsonAsync();
        Assert.Equal(("avery@example.com", "classic", true), (page["content"]!["email"]!.GetValue<string>(), page["design"]!.GetValue<string>(), page["searchable"]!.GetValue<bool>()));

        // Taken down: gone for everyone else, still there to edit.
        await client.PostAsJsonAsync($"{Url}/publish", new { published = false });
        await (await visitor.GetAsync($"/api/v1/public/portfolios/{slug}")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        Assert.True((await (await client.GetAsync(Url)).ReadJsonAsync())["exists"]!.GetValue<bool>());

        // Deleted: the address is free again and the start is a suggestion once more.
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync(Url)).StatusCode);
        Assert.False((await (await client.GetAsync(Url)).ReadJsonAsync())["exists"]!.GetValue<bool>());
    }

    [Fact]
    public async Task What_is_typed_is_checked_and_an_address_belongs_to_one_person()
    {
        var mine = await factory.NewUserClientAsync();
        var theirs = await factory.NewUserClientAsync();
        var slug = Slug();
        Assert.Equal(HttpStatusCode.OK, (await mine.PutAsJsonAsync(Url, new { slug, design = "modern", content = Content() })).StatusCode);

        // Somebody else cannot take the address, in any capitals; and their saving changes nothing of mine.
        var taken = await theirs.PutAsJsonAsync(Url, new { slug = slug.ToUpperInvariant(), design = "modern", content = Content("Mallory") });
        await taken.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        Assert.Contains("taken", (await taken.ReadJsonAsync())["errors"]!["slug"]![0]!.GetValue<string>());
        Assert.False((await (await theirs.GetAsync(Url)).ReadJsonAsync())["exists"]!.GetValue<bool>());
        Assert.Equal("Avery Example", (await (await mine.GetAsync(Url)).ReadJsonAsync())["content"]!["name"]!.GetValue<string>());

        // Each thing wrong is said where it is.
        var bad = await mine.PutAsJsonAsync(Url, new
        {
            slug = "Admin", design = "neon",
            content = new { name = "", email = "nope", links = new[] { new { label = "x", url = "javascript:alert(1)" } }, projects = new[] { new { name = "P", description = "", url = "data:text/html,x", technologies = Array.Empty<string>(), shown = true } } },
        });
        await bad.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        Assert.Equal(["content.email", "content.links[0].url", "content.name", "content.projects[0].url", "design", "slug"], (await bad.ReadJsonAsync())["errors"]!.AsObject().Select(e => e.Key).Order());
        // Nothing of the refused save was kept.
        Assert.Equal(slug, (await (await mine.GetAsync(Url)).ReadJsonAsync())["slug"]!.GetValue<string>());

        // Publishing needs something saved; and none of it works without signing in.
        await (await theirs.PostAsJsonAsync($"{Url}/publish", new { published = true })).AssertProblemAsync(HttpStatusCode.Conflict, "portfolio_missing");
        var visitor = factory.CreateClient();
        visitor.DefaultRequestHeaders.Add("X-CareerStudio-Client", "web");
        await (await visitor.GetAsync(Url)).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
        await (await visitor.PutAsJsonAsync(Url, new { slug = Slug(), design = "modern", content = Content() })).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
        await (await visitor.PostAsJsonAsync($"{Url}/publish", new { published = true })).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
        // A made-up or malformed address is simply not there.
        foreach (var name in new[] { "nobody-has-this-one", "..%2fadmin", "x" })
            Assert.Equal(HttpStatusCode.NotFound, (await visitor.GetAsync($"/api/v1/public/portfolios/{name}")).StatusCode);
    }
}
