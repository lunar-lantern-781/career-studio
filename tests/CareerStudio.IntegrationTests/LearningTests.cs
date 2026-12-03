using System.Net;
using System.Text.Json.Nodes;

namespace CareerStudio.IntegrationTests;

public class LearningTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string Url = "/api/v1/learning/progress";
    private static async Task<JsonArray> ListAsync(HttpClient client) => (await (await client.GetAsync(Url)).ReadJsonAsync())["items"]!.AsArray();
    private static Task<HttpResponseMessage> ReachAsync(HttpClient client, string lesson, object body) => client.SendJsonAsync(HttpMethod.Put, $"{Url}/{lesson}", body);

    [Fact]
    public async Task Progress_is_kept_with_the_account_moves_forward_only_and_is_each_persons_own()
    {
        var client = await factory.NewUserClientAsync();
        Assert.Empty(await ListAsync(client));

        var first = await (await ReachAsync(client, "load-balancing", new { step = 3 })).ReadJsonAsync();
        Assert.Equal(("load-balancing", 3, false), (first["lesson"]!.GetValue<string>(), first["step"]!.GetValue<int>(), first["done"]!.GetValue<bool>()));

        // Going back to re-read an earlier step does not undo what was reached.
        var back = await (await ReachAsync(client, "load-balancing", new { step = 1 })).ReadJsonAsync();
        Assert.Equal(3, back["step"]!.GetValue<int>());

        // The last step finishes the lesson, and it stays finished.
        var done = await (await ReachAsync(client, "load-balancing", new { step = 8, done = true })).ReadJsonAsync();
        Assert.Equal((8, true), (done["step"]!.GetValue<int>(), done["done"]!.GetValue<bool>()));
        var after = await (await ReachAsync(client, "load-balancing", new { step = 2, done = false })).ReadJsonAsync();
        Assert.Equal((8, true), (after["step"]!.GetValue<int>(), after["done"]!.GetValue<bool>()));

        await ReachAsync(client, "caching", new { step = 2 });
        Assert.Equal(["caching", "load-balancing"], (await ListAsync(client)).Select(i => i!["lesson"]!.GetValue<string>()));

        // Another account starts from nothing and cannot see or change this one's.
        var other = await factory.NewUserClientAsync();
        Assert.Empty(await ListAsync(other));
        await ReachAsync(other, "load-balancing", new { step = 1 });
        Assert.Equal(8, (await ListAsync(client)).Single(i => i!["lesson"]!.GetValue<string>() == "load-balancing")!["step"]!.GetValue<int>());

        // Starting again forgets this person's progress and nobody else's.
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync(Url)).StatusCode);
        Assert.Empty(await ListAsync(client));
        Assert.Single(await ListAsync(other));
    }

    [Theory]
    [InlineData("Load%20Balancing", 2)]
    [InlineData("..%2Fsecrets", 2)]
    [InlineData("load-balancing", 0)]
    [InlineData("load-balancing", 51)]
    public async Task What_is_not_a_lesson_or_a_step_is_refused(string lesson, int step)
    {
        var client = await factory.NewUserClientAsync();
        await (await ReachAsync(client, lesson, new { step })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        Assert.Empty(await ListAsync(client));
    }

    [Fact]
    public async Task Progress_needs_signing_in_and_the_request_header_that_guards_changes()
    {
        await (await factory.CreateClient().GetAsync(Url)).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
        var client = await factory.NewUserClientAsync();
        await (await client.SendJsonAsync(HttpMethod.Put, $"{Url}/caching", new { })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
    }
}
