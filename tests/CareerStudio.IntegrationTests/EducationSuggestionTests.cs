using System.Net;

namespace CareerStudio.IntegrationTests;

[Collection(ApiCollection.Name)]
public class EducationSuggestionTests(ApiFactory factory)
{
    [Theory]
    [InlineData("/api/v1/institutions?search=mit")]
    [InlineData("/api/v1/degrees?search=btech")]
    [InlineData("/api/v1/fields-of-study?search=cs")]
    public async Task Suggestions_need_a_signed_in_user(string url) =>
        Assert.Equal(HttpStatusCode.Unauthorized, (await factory.CreateClient().GetAsync(url)).StatusCode);

    [Theory]
    [InlineData("/api/v1/institutions?search=MIT", "Massachusetts Institute of Technology", "United States")]
    [InlineData("/api/v1/institutions?search=iit%20delhi", "Indian Institute of Technology Delhi", "India")]
    [InlineData("/api/v1/degrees?search=b.tech", "Bachelor of Technology", "B.Tech.")]
    [InlineData("/api/v1/degrees?search=b%20tech", "Bachelor of Technology", "B.Tech.")]
    [InlineData("/api/v1/fields-of-study?search=comp%20sci", "Computer Science", null)]
    public async Task Search_returns_the_best_match_first_with_its_quiet_detail(string url, string name, string? detail)
    {
        var client = await factory.NewUserClientAsync();
        var items = (await (await client.GetAsync(url)).ReadJsonAsync())["items"]!.AsArray();
        Assert.Equal(name, items[0]!["name"]!.GetValue<string>());
        Assert.Equal(detail, items[0]!["detail"]?.GetValue<string>());
    }

    [Theory]
    [InlineData("/api/v1/institutions")]
    [InlineData("/api/v1/institutions?search=")]
    [InlineData("/api/v1/institutions?search=a")]
    [InlineData("/api/v1/degrees?search=%20")]
    [InlineData("/api/v1/fields-of-study?search=zzzzqqqq")]
    public async Task Short_empty_or_unmatched_text_gives_an_empty_list(string url)
    {
        var client = await factory.NewUserClientAsync();
        var response = await client.GetAsync(url);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Empty((await response.ReadJsonAsync())["items"]!.AsArray());
    }

    [Fact]
    public async Task Results_are_capped_at_ten_and_a_huge_query_is_still_answered()
    {
        var client = await factory.NewUserClientAsync();
        var ten = (await (await client.GetAsync("/api/v1/institutions?search=university")).ReadJsonAsync())["items"]!.AsArray();
        Assert.Equal(10, ten.Count);
        var response = await client.GetAsync("/api/v1/institutions?search=" + new string('u', 5000));
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.True((await response.ReadJsonAsync())["items"]!.AsArray().Count <= 10);
    }

    [Theory]
    [InlineData("/api/v1/institutions")]
    [InlineData("/api/v1/degrees")]
    [InlineData("/api/v1/fields-of-study")]
    public async Task A_query_cut_in_the_middle_of_an_emoji_is_answered_not_an_error(string url)
    {
        var client = await factory.NewUserClientAsync();
        var response = await client.GetAsync($"{url}?search={Uri.EscapeDataString(new string('a', 99) + "\U0001F600")}");
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Empty((await response.ReadJsonAsync())["items"]!.AsArray());
        var lone = await client.GetAsync($"{url}?search=%ED%A0%80ab"); // not valid text at all
        Assert.True(lone.StatusCode is HttpStatusCode.OK or HttpStatusCode.BadRequest);
    }

    [Theory]
    [InlineData("USC", "University of Southern California")]
    [InlineData("TU Munich", "Technical University of Munich")]
    public async Task Well_known_short_names_lead_with_the_school_they_mean(string query, string first)
    {
        var client = await factory.NewUserClientAsync();
        var items = (await (await client.GetAsync($"/api/v1/institutions?search={Uri.EscapeDataString(query)}")).ReadJsonAsync())["items"]!.AsArray();
        Assert.Equal(first, items[0]!["name"]!.GetValue<string>());
    }
}
