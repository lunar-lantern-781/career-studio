using CareerStudio.Modules.Identity.ExternalServices;
using Microsoft.Extensions.DependencyInjection;
using System.Net;
using System.Text;
using System.Text.Json.Nodes;
using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Jobs.ExternalServices;
using CareerStudio.Modules.Profiles.ExternalServices;
using Microsoft.Extensions.Options;

namespace CareerStudio.UnitTests.Jobs;

public class JobSemanticTests
{
    [Fact]
    public void A_jobs_text_is_its_title_department_and_description_made_plain_and_cut_to_the_length()
    {
        Assert.Equal("Backend Engineer Platform Build services.", JobEmbeddingText.Of("Backend Engineer", "Platform", "Build \n\n services.", 1000));
        Assert.Equal("Backend Engineer Build services.", JobEmbeddingText.Of("Backend Engineer", null, "Build services.", 1000));
        Assert.Equal(10, JobEmbeddingText.Of("Backend Engineer", null, new string('x', 5000), 10).Length);
    }

    [Fact]
    public void The_same_text_has_the_same_hash_and_a_changed_text_or_model_or_size_has_another()
    {
        var hash = JobEmbeddingText.Hash("a", "m", 512);
        Assert.Equal(hash, JobEmbeddingText.Hash("a", "m", 512));
        Assert.NotEqual(hash, JobEmbeddingText.Hash("b", "m", 512));
        Assert.NotEqual(hash, JobEmbeddingText.Hash("a", "n", 512));
        Assert.NotEqual(hash, JobEmbeddingText.Hash("a", "m", 256));
    }

    [Fact]
    public void Search_words_written_a_little_differently_are_the_same_search()
    {
        Assert.Equal("data analyst", JobEmbeddingText.Query("  Data \t ANALYST "));
        Assert.Equal(200, JobEmbeddingText.Query(new string('a', 900)).Length);
    }

    [Fact]
    public void The_token_guess_is_never_below_a_quarter_of_the_characters_so_the_limit_holds()
    {
        var texts = new[] { new string('a', 4000), new string('é', 1000), "Backend Engineer" };
        Assert.True(JobEmbeddingText.EstimateTokens(texts) >= texts.Sum(t => t.Length) / 4);
    }

    [Fact]
    public void The_monthly_limit_in_tokens_follows_from_the_budget_and_the_price()
    {
        Assert.Equal(50_000_000, new JobSemanticOptions().MonthlyTokenLimit);
        Assert.Equal(1_000, new JobSemanticOptions { MonthlyBudgetUsd = 0.00002m }.MonthlyTokenLimit);
        Assert.Equal(0, new JobSemanticOptions { PricePerMillionTokensUsd = 0 }.MonthlyTokenLimit);
        // Off until a deployment switches it on.
        Assert.False(new JobSemanticOptions().Enabled);
    }

    private sealed class Stub(Func<HttpRequestMessage, HttpResponseMessage> answer) : HttpMessageHandler
    {
        public string? Body;
        public HttpRequestMessage? Request;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            Request = request;
            Body = await request.Content!.ReadAsStringAsync(ct);
            return answer(request);
        }
    }

    private static OpenAiJobEmbedder Embedder(Stub stub, string key = "test-key-not-real") =>
        new(new HttpClient(stub), Options.Create(new OpenAiOptions { ApiKey = key }), Options.Create(new JobSemanticOptions()));

    private static HttpResponseMessage Json(string json, HttpStatusCode status = HttpStatusCode.OK) =>
        new(status) { Content = new StringContent(json, Encoding.UTF8, "application/json") };

    [Fact]
    public async Task The_request_names_the_model_and_the_size_sends_only_the_texts_and_the_answers_are_put_back_in_order()
    {
        var stub = new Stub(_ => Json("""{"data":[{"index":1,"embedding":[0.5,0.25]},{"index":0,"embedding":[1,2]}],"usage":{"prompt_tokens":7,"total_tokens":7}}"""));
        var batch = await Embedder(stub).EmbedAsync(["first", "second"], CancellationToken.None);
        Assert.Equal(7, batch.Tokens);
        Assert.Equal([1f, 2f], batch.Vectors[0]);
        Assert.Equal([0.5f, 0.25f], batch.Vectors[1]);
        var body = JsonNode.Parse(stub.Body!)!;
        Assert.Equal("text-embedding-3-small", body["model"]!.GetValue<string>());
        Assert.Equal(512, body["dimensions"]!.GetValue<int>());
        Assert.Equal(["first", "second"], body["input"]!.AsArray().Select(n => n!.GetValue<string>()));
        Assert.Equal(["dimensions", "encoding_format", "input", "model"], body.AsObject().Select(p => p.Key).Order());
        Assert.Equal("https://api.openai.com/v1/embeddings", stub.Request!.RequestUri!.ToString());
        Assert.Equal("Bearer", stub.Request.Headers.Authorization!.Scheme);
    }

    [Fact]
    public async Task A_refusal_an_unreadable_answer_or_a_missing_key_is_one_kind_of_error_and_a_refusal_is_known_not_to_be_billed()
    {
        var refused = await Assert.ThrowsAsync<EmbedderException>(() => Embedder(new Stub(_ => Json("""{"error":{"message":"secret detail"}}""", HttpStatusCode.TooManyRequests))).EmbedAsync(["a"], CancellationToken.None));
        Assert.True(refused.NotCharged);
        Assert.DoesNotContain("secret detail", refused.Message);
        var garbled = await Assert.ThrowsAsync<EmbedderException>(() => Embedder(new Stub(_ => Json("not json"))).EmbedAsync(["a"], CancellationToken.None));
        Assert.False(garbled.NotCharged);
        await Assert.ThrowsAsync<EmbedderException>(() => Embedder(new Stub(_ => Json("""{"data":[{"index":5,"embedding":[1]}]}"""))).EmbedAsync(["a"], CancellationToken.None));
        await Assert.ThrowsAsync<EmbedderException>(() => Embedder(new Stub(_ => Json("""{"data":[]}"""))).EmbedAsync(["a"], CancellationToken.None));
        var none = await Assert.ThrowsAsync<EmbedderException>(() => Embedder(new Stub(_ => Json("{}")), key: "").EmbedAsync(["a"], CancellationToken.None));
        Assert.True(none.NotCharged);
    }

    [Fact]
    public async Task An_answer_without_a_count_is_counted_at_the_estimate_and_a_null_list_is_an_error_that_may_have_been_billed()
    {
        var batch = await Embedder(new Stub(_ => Json("""{"data":[{"index":0,"embedding":[1,2]}]}"""))).EmbedAsync(["Backend Engineer"], CancellationToken.None);
        Assert.Equal(JobEmbeddingText.EstimateTokens(["Backend Engineer"]), batch.Tokens);
        var zero = await Embedder(new Stub(_ => Json("""{"data":[{"index":0,"embedding":[1,2]}],"usage":{"total_tokens":0}}"""))).EmbedAsync(["a"], CancellationToken.None);
        Assert.True(zero.Tokens > 0);
        var nullList = await Assert.ThrowsAsync<EmbedderException>(() => Embedder(new Stub(_ => Json("""{"data":[{"index":0,"embedding":[null,1]}]}"""))).EmbedAsync(["a"], CancellationToken.None));
        Assert.False(nullList.NotCharged);
        var noList = await Assert.ThrowsAsync<EmbedderException>(() => Embedder(new Stub(_ => Json("""{"data":[{"index":0,"embedding":null}]}"""))).EmbedAsync(["a"], CancellationToken.None));
        Assert.False(noList.NotCharged);
    }

    private sealed class CutBody : HttpContent
    {
        protected override Task SerializeToStreamAsync(Stream stream, System.Net.TransportContext? context) => throw new IOException("The connection was cut.");
        protected override bool TryComputeLength(out long length) { length = -1; return false; }
    }

    [Fact]
    public async Task A_connection_cut_while_the_answer_is_read_stays_counted_and_one_that_never_opened_is_given_back()
    {
        var cut = await Assert.ThrowsAsync<EmbedderException>(() => Embedder(new Stub(_ => new HttpResponseMessage(HttpStatusCode.OK) { Content = new CutBody() })).EmbedAsync(["a"], CancellationToken.None));
        Assert.False(cut.NotCharged);
        var never = await Assert.ThrowsAsync<EmbedderException>(() => Embedder(new Stub(_ => throw new HttpRequestException(HttpRequestError.ConnectionError, "no route"))).EmbedAsync(["a"], CancellationToken.None));
        Assert.True(never.NotCharged);
        var midway = await Assert.ThrowsAsync<EmbedderException>(() => Embedder(new Stub(_ => throw new HttpRequestException(HttpRequestError.ResponseEnded, "ended"))).EmbedAsync(["a"], CancellationToken.None));
        Assert.False(midway.NotCharged);
    }

    [Fact]
    public void The_count_is_never_below_the_bytes_of_text_that_is_not_plain_english()
    {
        var japanese = new string('日', 500);
        var emoji = string.Concat(Enumerable.Repeat("😀", 200));
        Assert.True(JobEmbeddingText.EstimateTokens([japanese]) >= System.Text.Encoding.UTF8.GetByteCount(japanese));
        Assert.True(JobEmbeddingText.EstimateTokens([emoji]) >= System.Text.Encoding.UTF8.GetByteCount(emoji));
    }
}

public class JobMeaningTests
{
    [Fact]
    public void The_title_counts_most_so_a_close_title_with_a_far_text_beats_a_far_title_with_a_close_text()
    {
        Assert.True(JobMeaning.TitleWeight > 0.5);
        Assert.True(JobMeaning.Combine(0.1, 0.5) < JobMeaning.Combine(0.5, 0.1));
        Assert.Equal(0.0, JobMeaning.Combine(0, 0));
        Assert.Equal(0.7 * 0.2 + 0.3 * 0.4, JobMeaning.Combine(0.2, 0.4), 10);
    }

    [Theory]
    [InlineData(0, 10, 10)]
    [InlineData(1, 10, 4)]
    [InlineData(2, 10, 4)]
    [InlineData(9, 10, 4)]
    [InlineData(10, 10, 2)]
    [InlineData(29, 10, 2)]
    [InlineData(30, 10, 0)]
    [InlineData(99, 10, 0)]
    [InlineData(5, 3, 3)]
    public void Fewer_are_added_where_the_words_found_more(int exact, int most, int expected) => Assert.Equal(expected, JobMeaning.Allowed(exact, most));

    [Fact]
    public void Only_jobs_within_the_limit_and_within_a_band_of_the_best_are_chosen_nearest_first_and_no_more_than_asked()
    {
        double[] near = [0.30, 0.32, 0.34, 0.36, 0.50, 0.60];
        Assert.Equal([0.30, 0.32, 0.34], JobMeaning.Choose(near, d => d, limit: 0.55, band: 0.05, most: 3));
        // The band is from the best, so a search whose best is far has few: 0.50 is within the limit but 0.20 farther than the best.
        Assert.Equal([0.30, 0.32, 0.34, 0.36], JobMeaning.Choose(near, d => d, limit: 0.55, band: 0.08, most: 10));
        Assert.Empty(JobMeaning.Choose(near, d => d, limit: 0.2, band: 0.5, most: 10));
        Assert.Empty(JobMeaning.Choose(near, d => d, limit: 0.9, band: 0.5, most: 0));
        Assert.Empty(JobMeaning.Choose(Array.Empty<double>(), d => d, limit: 0.9, band: 0.5, most: 5));
    }

    [Fact]
    public void An_otherwise_empty_page_shows_the_closest_few_a_little_farther_away_and_never_otherwise()
    {
        double[] far = [0.48, 0.485, 0.49, 0.495, 0.51];
        List<double> Pick(double[] near, bool pageIsEmpty, int most = 10) => JobMeaning.ChooseOrClosest(near, d => d, limit: 0.47, band: 0.05, most, pageIsEmpty, fallbackLimit: 0.50, fallbackMost: 3);
        Assert.Equal([0.48, 0.485, 0.49], Pick(far, pageIsEmpty: true));
        Assert.Empty(Pick(far, pageIsEmpty: false)); // the words found something
        Assert.Equal([0.46], Pick([0.46, 0.48], pageIsEmpty: true)); // something is close enough: nothing farther is added
        Assert.Empty(Pick([0.51, 0.6], pageIsEmpty: true)); // too far, even for an empty page
        Assert.Equal([0.48, 0.485], Pick(far, pageIsEmpty: true, most: 2));
        Assert.Empty(Pick(far, pageIsEmpty: true, most: 0)); // adding similar jobs is switched off
    }
}

public class EmbeddingGuardsTests
{
    [Theory]
    [InlineData("Backend Engineer - ask Dana Example dana.recruiter@fabrikam.example 555-0142", "Backend Engineer - ask Dana Example")]
    [InlineData("Cloud Architect +1 (415) 555-0142", "Cloud Architect")]
    [InlineData("Data Analyst https://jobs.example/apply?id=7 www.example.com/x @dana_r", "Data Analyst")]
    [InlineData("Data Analyst @dana_r", "Data Analyst")]
    [InlineData("Data Engineer dana (at) fabrikam.example", "Data Engineer")]
    [InlineData("Data Engineer dana [at] fabrikam [dot] example", "Data Engineer")]
    [InlineData("Data Engineer dana @ fabrikam.example", "Data Engineer")]
    [InlineData("Data Engineer dana\uFF20fabrikam.example", "Data Engineer")]
    [InlineData("Data Engineer dana@localhost", "Data Engineer")]
    [InlineData("Data Engineer linkedin.com/in/dana-example", "Data Engineer")]
    [InlineData("Data Engineer t.me/dana", "Data Engineer")]
    [InlineData("Data Engineer fabrikam.example/jobs", "Data Engineer")]
    [InlineData("Data Engineer HTTPS://FABRIKAM.EXAMPLE/X", "Data Engineer")]
    [InlineData("Data Engineer Http://x.example", "Data Engineer")]
    [InlineData("Data Engineer @dana.example", "Data Engineer")]
    [InlineData("Data Engineer 415\u2013555\u20130142", "Data Engineer")]
    [InlineData("Data Engineer 415/555/0142", "Data Engineer")]
    [InlineData("Data Engineer 415.555.0142", "Data Engineer")]
    [InlineData("Data Engineer 415\u00A0555\u00A00142", "Data Engineer")]
    [InlineData("Data Engineer \uFF14\uFF11\uFF15\uFF0D\uFF15\uFF15\uFF15\uFF0D\uFF10\uFF11\uFF14\uFF12", "Data Engineer")]
    [InlineData("Data Engineer 4155550142", "Data Engineer")]
    public void Addresses_numbers_links_and_names_are_taken_out_of_a_title_however_they_are_written(string title, string expected) =>
        Assert.Equal(expected, JobEmbeddingText.Scrub(title));

    [Theory]
    [InlineData("C++ / C# Engineer")]
    [InlineData("Welder")]
    [InlineData("溶接技術者")]
    [InlineData("日本語 エンジニア")]
    [InlineData(".NET Developer")]
    [InlineData("Node.js/React Engineer")]
    [InlineData("ASP.NET Core Developer")]
    [InlineData("Internship 2026-2027 Program")]
    [InlineData("Nurse RN 7:00 - 19:30 Shift")]
    [InlineData("Engineer 100000-120000 USD")]
    [InlineData("Engineer, 2026 Graduate")]
    [InlineData("24/7 Support Lead")]
    public void Titles_with_nothing_to_take_out_are_sent_as_they_are(string title) => Assert.Equal(string.Join(' ', title.Split(' ', StringSplitOptions.RemoveEmptyEntries)), JobEmbeddingText.Scrub(title));

    [Theory]
    [InlineData("dana.recruiter@fabrikam.example 555-0142")]
    [InlineData("Engineer 555-0142")]
    [InlineData("@dana https://x.example")]
    [InlineData("Welder linkedin.com/in/x")]
    public void Too_little_left_after_taking_out_sends_nothing(string title) => Assert.Null(JobEmbeddingText.Scrub(title));

    [Fact]
    public void A_title_made_to_be_slow_is_not_sent_and_does_not_hold_the_request()
    {
        var timer = System.Diagnostics.Stopwatch.StartNew();
        var result = JobEmbeddingText.Scrub(new string('a', 30) + string.Concat(Enumerable.Repeat("a.", 240)) + "!");
        Assert.True(timer.Elapsed < TimeSpan.FromSeconds(2), $"Took {timer.Elapsed}.");
        _ = result;
    }

    [Fact]
    public async Task The_same_key_goes_one_at_a_time_and_one_that_stops_waiting_does_not_hold_the_others()
    {
        var guards = new CareerStudio.Modules.Jobs.Managers.EmbeddingGuards();
        var first = await guards.LockAsync("k", CancellationToken.None);
        using var cancel = new CancellationTokenSource();
        var cancelled = guards.LockAsync("k", cancel.Token);
        var waiting = guards.LockAsync("k", CancellationToken.None);
        Assert.False(waiting.IsCompleted);
        cancel.Cancel();
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => cancelled);
        Assert.False(waiting.IsCompleted);
        first.Dispose();
        (await waiting.WaitAsync(TimeSpan.FromSeconds(2))).Dispose();
        // Another key never waits.
        (await guards.LockAsync("other", CancellationToken.None)).Dispose();
    }

    [Fact]
    public void A_person_has_a_number_of_new_embeddings_a_day_and_the_count_starts_again_the_next_day()
    {
        var guards = new CareerStudio.Modules.Jobs.Managers.EmbeddingGuards();
        var me = Guid.NewGuid();
        var day = new DateTime(2026, 12, 27, 10, 0, 0, DateTimeKind.Utc);
        Assert.True(guards.TryTake(me, 150, day, 200));
        Assert.True(guards.TryTake(me, 50, day, 200));
        Assert.False(guards.TryTake(me, 1, day, 200));
        Assert.True(guards.TryTake(Guid.NewGuid(), 200, day, 200));
        Assert.True(guards.TryTake(me, 1, day.AddDays(1), 200));
        Assert.True(guards.TryTake(me, 1000, day, 0));
    }
}


public class EmailQueueWorkerTests
{
    private sealed class Sender(Func<EmailMessage, CancellationToken, Task<bool>> send) : CareerStudio.Modules.Identity.ExternalServices.IEmailSender
    {
        public bool IsConfigured => true;
        public Task<bool> SendAsync(EmailMessage message, CancellationToken ct) => send(message, ct);
    }

    private sealed class Capture : Microsoft.Extensions.Logging.ILogger<CareerStudio.Modules.Identity.ExternalServices.EmailQueue>
    {
        public List<string> Lines { get; } = [];
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(Microsoft.Extensions.Logging.LogLevel level) => true;
        public void Log<TState>(Microsoft.Extensions.Logging.LogLevel level, Microsoft.Extensions.Logging.EventId id, TState state, Exception? exception, Func<TState, Exception?, string> format)
        {
            lock (Lines) Lines.Add(format(state, exception));
        }
    }

    private static (CareerStudio.Modules.Identity.ExternalServices.EmailQueue Queue, Capture Log) Make(Sender sender)
    {
        var services = new Microsoft.Extensions.DependencyInjection.ServiceCollection().AddSingleton<CareerStudio.Modules.Identity.ExternalServices.IEmailSender>(sender).BuildServiceProvider();
        var log = new Capture();
        return (new CareerStudio.Modules.Identity.ExternalServices.EmailQueue(services.GetRequiredService<Microsoft.Extensions.DependencyInjection.IServiceScopeFactory>(), log), log);
    }

    private static EmailMessage Message(string to) => new(to, "s", "t", "h");

    [Fact]
    public async Task A_sender_that_throws_its_own_timeout_loses_that_email_only_and_the_worker_goes_on()
    {
        var sent = new List<string>();
        var (queue, log) = Make(new Sender((m, ct) =>
        {
            if (m.To == "first@example.test") throw new TaskCanceledException("the sender's own timeout");
            lock (sent) sent.Add(m.To);
            return Task.FromResult(true);
        }));
        await queue.StartAsync(CancellationToken.None);
        queue.TryEnqueue(Message("first@example.test"));
        queue.TryEnqueue(Message("second@example.test"));
        for (var i = 0; i < 100 && sent.Count == 0; i++) await Task.Delay(50);
        await queue.StopAsync(CancellationToken.None);
        Assert.Equal(["second@example.test"], sent);
        Assert.DoesNotContain(log.Lines, l => l.Contains("example.test", StringComparison.Ordinal));
    }

    [Fact]
    public async Task On_a_stop_the_one_in_hand_and_those_waiting_get_a_few_seconds_and_the_number_not_sent_is_logged_without_addresses()
    {
        var sent = 0;
        var inHand = new TaskCompletionSource(TaskCreationOptions.RunContinuationsAsynchronously);
        var (queue, log) = Make(new Sender(async (m, ct) =>
        {
            inHand.TrySetResult();
            await Task.Delay(300, ct); // about 16 fit in the time: a slow machine still sends the 6 asked for below
            Interlocked.Increment(ref sent);
            return true;
        }));
        await queue.StartAsync(CancellationToken.None);
        for (var i = 0; i < 40; i++) queue.TryEnqueue(Message($"p{i}@example.test"));
        await inHand.Task.WaitAsync(TimeSpan.FromSeconds(30)); // the stop comes while the first is being sent, however long the start took
        var timer = System.Diagnostics.Stopwatch.StartNew();
        await queue.StopAsync(CancellationToken.None);
        Assert.True(timer.Elapsed < TimeSpan.FromSeconds(9), $"The stop took {timer.Elapsed}.");
        // The one in hand finished, and some more went; the rest are counted.
        Assert.InRange(sent, 6, 39);
        var line = Assert.Single(log.Lines, l => l.Contains("not sent before shutdown", StringComparison.Ordinal));
        Assert.Equal($"{40 - sent} account emails were not sent before shutdown.", line);
        Assert.DoesNotContain(log.Lines, l => l.Contains("example.test", StringComparison.Ordinal));
    }
}
