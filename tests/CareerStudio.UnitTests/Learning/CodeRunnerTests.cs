using System.Text;
using System.Text.Json;
using CareerStudio.Modules.Learning.ExternalServices;

namespace CareerStudio.UnitTests.Learning;

public class CodeRunnerTests
{
    private static string B64(string text) => Convert.ToBase64String(Encoding.UTF8.GetBytes(text));
    private static CodeRunResult Parse(string json) => Judge0Runner.Parse(JsonDocument.Parse(json).RootElement);

    [Fact]
    public void The_program_and_its_input_are_sent_encoded_with_the_limits_set()
    {
        var body = Judge0Runner.RequestBody(30, "Console.WriteLine(\"héllo\");", "5\n", new CodeRunnerOptions { CpuSeconds = 4, MemoryKb = 128_000 });

        Assert.Equal(30, body["language_id"]!.GetValue<int>());
        Assert.Equal("Console.WriteLine(\"héllo\");", Encoding.UTF8.GetString(Convert.FromBase64String(body["source_code"]!.GetValue<string>())));
        Assert.Equal("5\n", Encoding.UTF8.GetString(Convert.FromBase64String(body["stdin"]!.GetValue<string>())));
        Assert.Equal((4d, 8d, 128_000), (body["cpu_time_limit"]!.GetValue<double>(), body["wall_time_limit"]!.GetValue<double>(), body["memory_limit"]!.GetValue<int>()));
        // A learner's program is not given the network.
        Assert.False(body["enable_network"]!.GetValue<bool>());
    }

    [Fact]
    public void A_server_of_ones_own_is_given_its_token_and_RapidAPI_its_two_headers()
    {
        using var own = Judge0Runner.BuildRequest("http://192.168.1.20:2358/", "test-token", new());
        Assert.Equal("http://192.168.1.20:2358/submissions?base64_encoded=true&wait=true&fields=stdout,stderr,compile_output,message,status,time", own.RequestUri!.ToString());
        Assert.Equal("test-token", own.Headers.GetValues("X-Auth-Token").Single());
        Assert.False(own.Headers.Contains("X-RapidAPI-Key"));

        using var rented = Judge0Runner.BuildRequest("https://judge0-extra-ce.p.rapidapi.com", "test-key", new());
        Assert.Equal(("test-key", "judge0-extra-ce.p.rapidapi.com"), (rented.Headers.GetValues("X-RapidAPI-Key").Single(), rented.Headers.GetValues("X-RapidAPI-Host").Single()));
        Assert.False(rented.Headers.Contains("X-Auth-Token"));
    }

    [Fact]
    public void The_time_is_read_whether_it_comes_as_text_or_as_a_number()
    {
        Assert.Equal(1500, Parse("""{"time":1.5,"status":{"id":3}}""").TimeMs);
        Assert.Equal(1, Parse("""{"time":"0.001","status":{"id":3}}""").TimeMs);
    }

    [Fact]
    public void A_program_that_ran_gives_back_what_it_printed()
    {
        var result = Parse($$$"""{"stdout":"{{{B64("15\nhéllo\n")}}}","stderr":null,"compile_output":null,"message":null,"time":"0.042","status":{"id":3,"description":"Accepted"}}""");

        Assert.Equal((RunOutcomes.Ok, "15\nhéllo\n", "", "", 42), (result.Outcome, result.Stdout, result.Stderr, result.CompileOutput, result.TimeMs));
    }

    [Theory]
    [InlineData(6, RunOutcomes.CompileError)]
    [InlineData(5, RunOutcomes.TimedOut)]
    [InlineData(7, RunOutcomes.RuntimeError)]
    [InlineData(11, RunOutcomes.RuntimeError)]
    [InlineData(12, RunOutcomes.RuntimeError)]
    public void What_went_wrong_is_told_apart(int status, string outcome)
    {
        var result = Parse($$$"""{"stdout":null,"stderr":"{{{B64("boom")}}}","compile_output":"{{{B64("Main.cs(3,5): error CS1002: ; expected")}}}","message":"{{{B64("Exited with error status 134")}}}","time":null,"status":{"id":{{{status}}}}}""");

        Assert.Equal(outcome, result.Outcome);
        Assert.Equal("Main.cs(3,5): error CS1002: ; expected", result.CompileOutput);
        Assert.Equal("boom", result.Stderr);
        Assert.Null(result.TimeMs);
    }

    [Fact]
    public void A_crash_with_nothing_on_stderr_shows_the_services_own_message()
    {
        var result = Parse($$$"""{"stdout":null,"stderr":null,"compile_output":null,"message":"{{{B64("Exited with error status 139")}}}","status":{"id":11}}""");

        Assert.Equal((RunOutcomes.RuntimeError, "Exited with error status 139"), (result.Outcome, result.Stderr));
    }

    [Fact]
    public void Output_is_text_cut_to_size_with_control_characters_taken_out()
    {
        var result = Parse($$$"""{"stdout":"{{{B64("a\u0007b\tc\r\nd" + new string('x', 30_000))}}}","status":{"id":3}}""");

        Assert.StartsWith("ab\tc\nd", result.Stdout);
        Assert.DoesNotContain('\u0007', result.Stdout);
        Assert.EndsWith("(cut: too much output)", result.Stdout);
        Assert.True(result.Stdout.Length < Judge0Runner.MaxOutput + 40);
        // Text that is not base64 after all is taken as it is, not thrown on.
        Assert.Equal("plain text!", Parse("""{"stdout":"plain text!","status":{"id":3}}""").Stdout);
    }

    [Theory]
    [InlineData("""{"status":{"id":13,"description":"Internal Error"}}""")]
    [InlineData("""{"status":{"id":1,"description":"In Queue"}}""")]
    [InlineData("""{"error":"no"}""")]
    [InlineData("[]")]
    public void An_answer_that_is_not_a_result_is_a_failure_of_the_service_not_of_the_program(string json)
    {
        Assert.Throws<CodeRunnerException>(() => Parse(json));
    }
}
