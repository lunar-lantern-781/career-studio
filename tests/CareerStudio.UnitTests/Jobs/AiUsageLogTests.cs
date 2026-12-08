using System.Text.Json.Nodes;
using CareerStudio.Modules.Ai.BusinessObjects;

namespace CareerStudio.UnitTests.Jobs;

public class AiUsageLogTests
{
    [Fact]
    public void Calls_are_recorded_with_time_tokens_and_an_estimated_cost_and_survive_a_restart()
    {
        var file = Path.Combine(Path.GetTempPath(), $"ai-usage-{Guid.NewGuid():N}.jsonl");
        try
        {
            var log = new AiUsageLog(file);
            // The Responses API's names…
            log.Record("tailoring", "gpt-5.6-luna", TimeSpan.FromSeconds(12.34), JsonNode.Parse(
                """{"usage":{"input_tokens":10000,"input_tokens_details":{"cached_tokens":2000},"output_tokens":5000,"output_tokens_details":{"reasoning_tokens":1500}},"service_tier":"default"}""")!.AsObject());
            // …and chat completions' names, on a model with no listed price.
            log.Record("extraction", "some-other-model", TimeSpan.FromSeconds(3), JsonNode.Parse("""{"usage":{"prompt_tokens":700,"completion_tokens":300}}""")!.AsObject());
            log.Record("tailoring", "gpt-5.6-luna", TimeSpan.FromSeconds(8), null); // no usage reported

            var latest = log.Recent();
            Assert.Equal(3, latest.Count);
            var first = latest[2];
            Assert.Equal(("tailoring", "gpt-5.6-luna", 12.3, 10000, 2000, 5000, 1500), (first.Task, first.Model, first.Seconds, first.InputTokens, first.CachedTokens, first.OutputTokens, first.ReasoningTokens));
            Assert.Equal(0.00764, first.Cost); // 8,000 × $0.20 + 2,000 × $0.02 + 5,000 × $1.20, per million
            Assert.Equal((700, 300, null), (latest[1].InputTokens, latest[1].OutputTokens, latest[1].Cost));

            var totals = log.Totals();
            var tailoring = totals.Single(t => t.Task == "tailoring");
            Assert.Equal((2, 10.2, 10000, 5000), (tailoring.Calls, tailoring.AverageSeconds, tailoring.InputTokens, tailoring.OutputTokens));

            Assert.Equal(3, new AiUsageLog(file).Recent().Count); // read back from the file
            Assert.DoesNotContain("prompt", File.ReadAllText(file).Replace("prompt_tokens", "")); // figures only
        }
        finally { File.Delete(file); }
    }

    [Fact]
    public void The_fast_tier_is_costed_at_twice_the_rate()
    {
        var log = new AiUsageLog(null);
        log.Record("tailoring", "gpt-5.6-luna", TimeSpan.FromSeconds(1), JsonNode.Parse("""{"usage":{"input_tokens":1000000,"output_tokens":0},"service_tier":"priority"}""")!.AsObject());
        Assert.Equal(0.40, log.Recent()[0].Cost);
    }
}
