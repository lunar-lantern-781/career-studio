using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;

namespace CareerStudio.IntegrationTests;

public class InterviewPrepBasicTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private const string Url = PositionHelpers.Url;

    [Fact]
    public async Task Without_the_ai_agent_the_preparation_is_the_named_skills_compared_with_the_profile()
    {
        var client = await factory.NewUserClientAsync();
        var other = await factory.NewUserClientAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();

        // Nothing yet; and with no skills in the profile there is nothing to compare with.
        Assert.Null((await (await client.GetAsync($"{Url}/{id}/prep")).ReadJsonAsync())["prep"]);
        await (await client.PostAsync($"{Url}/{id}/prep", null)).AssertProblemAsync(HttpStatusCode.Conflict, "profile_empty");

        await client.SetSkillsAsync("C#", "SQL Server");
        var response = await client.PostAsync($"{Url}/{id}/prep", null);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var prep = await response.ReadJsonAsync();
        Assert.Equal(("basic", ""), (prep["method"]!.GetValue<string>(), prep["roleFocus"]!.GetValue<string>()));
        var topics = prep["topics"]!.AsArray().Select(t => $"{t!["topic"]!.GetValue<string>()}|{t["status"]!.GetValue<string>()}").ToArray();
        Assert.Contains("C#|strong", topics);          // the first skill given is a top strength
        Assert.Contains("SQL Server|refresh", topics);
        Assert.Contains("Kubernetes|learn", topics);
        Assert.Empty(prep["questions"]!.AsArray());
        Assert.Contains(prep["warnings"]!.AsArray(), w => w!.GetValue<string>().StartsWith("This is the basic list"));

        // Kept with the position, and private to its owner.
        var kept = (await (await client.GetAsync($"{Url}/{id}/prep")).ReadJsonAsync())["prep"]!;
        Assert.Equal(prep["topics"]!.ToJsonString(), kept["topics"]!.ToJsonString());
        await (await other.GetAsync($"{Url}/{id}/prep")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        await (await other.PostAsync($"{Url}/{id}/prep", null)).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        await (await factory.CreateClient().GetAsync($"{Url}/{id}/prep")).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");

        // An explanation is written by AI only: without it the request is refused, not faked.
        await (await client.PostAsJsonAsync($"{Url}/{id}/prep/explain", new { topic = "Kubernetes" })).AssertProblemAsync(HttpStatusCode.ServiceUnavailable, "ai_unavailable");
        await (await client.PostAsJsonAsync($"{Url}/{id}/prep/answer", new { question = "Anything?" })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed"); // the basic list has no questions
    }
}

public class InterviewPrepAgentTests(AiEnabledFactory factory) : IClassFixture<AiEnabledFactory>
{
    private const string Url = PositionHelpers.Url;
    private const string Empty = """{"role_focus":"","expectations":[],"topics":[],"questions":[],"stories":[]}""";

    [Fact]
    public async Task The_agent_is_given_this_persons_skills_and_work_and_what_it_says_is_checked()
    {
        var client = await factory.NewUserClientAsync();
        await client.SetBaseResumeAsync();
        await client.SetSkillsAsync("C#", "SQL Server");
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();

        // A first run, to see what the agent is given about the person.
        factory.Model.Fail = false;
        factory.Model.Answer = Empty;
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync($"{Url}/{id}/prep", null)).StatusCode);
        var candidate = JsonNode.Parse(factory.Model.OutputsByTool["get_candidate"])!;
        Assert.Equal(["C#", "SQL Server"], candidate["skills"]!.AsArray().Select(s => s!["name"]!.GetValue<string>()));
        var work = candidate["work"]!.AsArray()[0]!;
        var position = work["position"]!.GetValue<string>();
        Assert.StartsWith("Lead Engineer, Northwind", position);
        Assert.Contains("Rebuilt the payments ledger in C#, cutting processing time by 30%.", work["points"]!.AsArray().Select(p => p!.GetValue<string>()));
        // The person's name and contact details are not sent.
        Assert.DoesNotContain("Avery", factory.Model.OutputsByTool["get_candidate"]);
        Assert.DoesNotContain("avery@example.com", factory.Model.OutputsByTool["get_candidate"]);
        Assert.Contains("Requirements: C#, ASP.NET Core and SQL Server.", factory.Model.UserInputs.Last());

        factory.Model.Answer = new JsonObject
        {
            ["role_focus"] = "You will build and run the bank's backend services in C#.",
            ["expectations"] = new JsonArray(
                new JsonObject { ["area"] = "Backend services", ["why"] = "You would own the APIs.", ["evidence"] = "C#, ASP.NET Core and SQL Server" },
                new JsonObject { ["area"] = "Team leadership", ["why"] = "You would lead.", ["evidence"] = "manage twenty engineers" }),
            ["topics"] = new JsonArray(
                new JsonObject { ["topic"] = "C#", ["priority"] = "high", ["profile_skill"] = "C#", ["what_to_know"] = new JsonArray("async and await", "LINQ"), ["evidence"] = "Requirements: C#" },
                new JsonObject { ["topic"] = "Kubernetes", ["priority"] = "medium", ["profile_skill"] = "C#", ["what_to_know"] = new JsonArray("Pods and deployments"), ["evidence"] = "Nice to have: Kubernetes" },
                new JsonObject { ["topic"] = "ASP.NET Core", ["priority"] = "high", ["profile_skill"] = "Blazor", ["what_to_know"] = new JsonArray("Middleware"), ["evidence"] = "" }),
            ["questions"] = new JsonArray(
                new JsonObject { ["question"] = "How does async and await free a thread?", ["kind"] = "technical", ["topic"] = "C#", ["good_answer"] = new JsonArray("No thread waits", "The method resumes later") }),
            ["stories"] = new JsonArray(
                new JsonObject { ["about"] = "Backend services", ["from_work"] = position, ["prompt"] = "Tell how you rebuilt the payments ledger and what it saved." },
                new JsonObject { ["about"] = "Team leadership", ["from_work"] = "Director, Somewhere Else (2001 to 2005)", ["prompt"] = "Tell how you ran a department." }),
        }.ToJsonString();

        var prep = await (await client.PostAsync($"{Url}/{id}/prep", null)).ReadJsonAsync();
        Assert.Equal(("ai", "fake-model", "You will build and run the bank's backend services in C#."), (prep["method"]!.GetValue<string>(), prep["model"]!.GetValue<string>(), prep["roleFocus"]!.GetValue<string>()));
        // Evidence that is not in the description is dropped.
        Assert.Equal(["C#, ASP.NET Core and SQL Server", ""], prep["expectations"]!.AsArray().Select(e => e!["evidence"]!.GetValue<string>()));
        // The profile decides: ASP.NET Core is not in it (and Blazor is not either), so it is to learn. Kubernetes was pointed at C#, which is there.
        Assert.Equal(["ASP.NET Core|high|learn|", "C#|high|strong|C#", "Kubernetes|medium|strong|C#"],
            prep["topics"]!.AsArray().Select(t => $"{t!["topic"]!.GetValue<string>()}|{t["priority"]!.GetValue<string>()}|{t["status"]!.GetValue<string>()}|{t["profileSkill"]?.GetValue<string>()}"));
        Assert.Equal("C#", prep["questions"]![0]!["topic"]!.GetValue<string>());
        // Only the story about a position the resume has.
        Assert.Equal([position], prep["stories"]!.AsArray().Select(s => s!["fromWork"]!.GetValue<string>()));
        Assert.Empty(prep["warnings"]!.AsArray());
        Assert.Equal("ai", (await (await client.GetAsync($"{Url}/{id}/prep")).ReadJsonAsync())["prep"]!["method"]!.GetValue<string>());
    }

    [Fact]
    public async Task When_the_agent_fails_the_basic_list_is_given_and_the_allowance_is_not_used()
    {
        var client = await factory.NewUserClientAsync();
        await client.SetSkillsAsync("C#");
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        var before = (await (await client.GetAsync("/api/v1/ai-budget")).ReadJsonAsync())["used"]!.GetValue<int>();

        factory.Model.Fail = true;
        try
        {
            var prep = await (await client.PostAsync($"{Url}/{id}/prep", null)).ReadJsonAsync();
            Assert.Equal("basic", prep["method"]!.GetValue<string>());
            Assert.Contains("The AI agent was not available.", prep["warnings"]!.AsArray().Select(w => w!.GetValue<string>()));
            Assert.Contains("C#|strong", prep["topics"]!.AsArray().Select(t => $"{t!["topic"]!.GetValue<string>()}|{t["status"]!.GetValue<string>()}"));
        }
        finally { factory.Model.Fail = false; }
        Assert.Equal(before, (await (await client.GetAsync("/api/v1/ai-budget")).ReadJsonAsync())["used"]!.GetValue<int>());
    }

    [Fact]
    public async Task A_topic_is_explained_in_depth_on_request_kept_with_the_preparation_and_survives_preparing_again()
    {
        var client = await factory.NewUserClientAsync();
        var other = await factory.NewUserClientAsync();
        await client.SetSkillsAsync("C#", "SQL Server");
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        var explain = $"{Url}/{id}/prep/explain";
        factory.Model.Fail = false;

        // Nothing to explain before there is a preparation.
        await (await client.PostAsJsonAsync(explain, new { topic = "C#" })).AssertProblemAsync(HttpStatusCode.Conflict, "no_preparation");

        const string Prepared = """{"role_focus":"Backend work.","expectations":[],"topics":[{"topic":"SQL Server","priority":"high","profile_skill":"SQL Server","what_to_know":["Reading an execution plan","Index seek and scan"],"evidence":""},{"topic":"Kubernetes","priority":"low","profile_skill":null,"what_to_know":[],"evidence":""}],"questions":[],"stories":[]}""";
        factory.Model.Answer = Prepared;
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync($"{Url}/{id}/prep", null)).StatusCode);
        await (await client.PostAsJsonAsync(explain, new { topic = "Rust" })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        await (await other.PostAsJsonAsync(explain, new { topic = "SQL Server" })).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");

        factory.Model.Answer = """{"overview":"They want to know you measure before you change anything.","points":[{"point":"Plans","explanation":"An execution plan shows how the engine runs the query.","example":"SET STATISTICS IO ON;\nSELECT * FROM Orders WHERE Id = 42;","say_it":"I start from the actual plan."},{"point":"Seeks","explanation":"A seek walks the index to the rows; a scan reads it all.","example":"","say_it":""}],"mistakes":["Adding indexes before measuring"]}""";
        var before = (await (await client.GetAsync("/api/v1/ai-budget")).ReadJsonAsync())["used"]!.GetValue<int>();
        var prep = await (await client.PostAsJsonAsync(explain, new { topic = "sql server" })).ReadJsonAsync();
        var detail = prep["topics"]!.AsArray().Single(t => t!["topic"]!.GetValue<string>() == "SQL Server")!["detail"]!;
        Assert.Equal("They want to know you measure before you change anything.", detail["overview"]!.GetValue<string>());
        // Under the topic's own points, in order, with the example kept line by line.
        Assert.Equal(["Reading an execution plan", "Index seek and scan"], detail["points"]!.AsArray().Select(p => p!["point"]!.GetValue<string>()));
        Assert.Equal("SET STATISTICS IO ON;\nSELECT * FROM Orders WHERE Id = 42;", detail["points"]![0]!["example"]!.GetValue<string>());
        Assert.Equal("fake-model", detail["model"]!.GetValue<string>());
        Assert.Null(prep["topics"]!.AsArray().Single(t => t!["topic"]!.GetValue<string>() == "Kubernetes")!["detail"]);
        Assert.Equal(before + 1, (await (await client.GetAsync("/api/v1/ai-budget")).ReadJsonAsync())["used"]!.GetValue<int>());

        // What the explainer was sent: the job, the topic, its points and how well it is known. Nothing else about the person.
        var sent = factory.Model.UserInputs.Last();
        Assert.Contains("Topic: SQL Server\nPoints to explain:\n1. Reading an execution plan\n2. Index seek and scan", sent);
        Assert.Contains("How well the candidate knows this topic: has used it", sent);
        Assert.DoesNotContain("Avery", sent);
        Assert.DoesNotContain("Northwind", sent);

        // A failure costs nothing and leaves what was there.
        factory.Model.Fail = true;
        try { await (await client.PostAsJsonAsync(explain, new { topic = "Kubernetes" })).AssertProblemAsync(HttpStatusCode.ServiceUnavailable, "ai_unavailable"); }
        finally { factory.Model.Fail = false; }
        Assert.Equal(before + 1, (await (await client.GetAsync("/api/v1/ai-budget")).ReadJsonAsync())["used"]!.GetValue<int>());

        // Preparing again keeps the explanation for a topic that is still there.
        factory.Model.Answer = Prepared;
        var again = await (await client.PostAsync($"{Url}/{id}/prep", null)).ReadJsonAsync();
        Assert.NotNull(again["topics"]!.AsArray().Single(t => t!["topic"]!.GetValue<string>() == "SQL Server")!["detail"]);
        Assert.NotNull((await (await client.GetAsync($"{Url}/{id}/prep")).ReadJsonAsync())["prep"]!["topics"]![0]!["detail"]);
    }

    [Fact]
    public async Task A_full_answer_is_written_on_request_and_only_a_question_about_the_persons_past_is_given_their_work()
    {
        var client = await factory.NewUserClientAsync();
        var other = await factory.NewUserClientAsync();
        await client.SetBaseResumeAsync();
        await client.SetSkillsAsync("C#", "SQL Server");
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        var answerUrl = $"{Url}/{id}/prep/answer";
        factory.Model.Fail = false;
        await (await client.PostAsJsonAsync(answerUrl, new { question = "Q?" })).AssertProblemAsync(HttpStatusCode.Conflict, "no_preparation");

        const string Prepared = """{"role_focus":"Backend work.","expectations":[],"topics":[{"topic":"SQL Server","priority":"high","profile_skill":"SQL Server","what_to_know":[],"evidence":""}],"questions":[{"question":"How does an index help a query?","kind":"technical","topic":"SQL Server","good_answer":["Fewer pages read"]},{"question":"Tell me about a time you made something faster.","kind":"behavioral","topic":"","good_answer":[]}],"stories":[]}""";
        factory.Model.Answer = Prepared;
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync($"{Url}/{id}/prep", null)).StatusCode);
        await (await client.PostAsJsonAsync(answerUrl, new { question = "Something else?" })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        await (await other.PostAsJsonAsync(answerUrl, new { question = "How does an index help a query?" })).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");

        // A question about the subject: the person's work is not sent.
        factory.Model.OutputsByTool.Clear();
        factory.Model.Answer = """{"answer":"An index lets the engine seek straight to the rows.","example":"CREATE INDEX IX_Orders_Customer ON Orders (CustomerId);","follow_ups":["What is a covering index?"]}""";
        var prep = await (await client.PostAsJsonAsync(answerUrl, new { question = "how does an index help a query?" })).ReadJsonAsync();
        var technical = prep["questions"]![0]!["answer"]!;
        Assert.Equal(("An index lets the engine seek straight to the rows.", "CREATE INDEX IX_Orders_Customer ON Orders (CustomerId);", false),
            (technical["answer"]!.GetValue<string>(), technical["example"]!.GetValue<string>(), technical["fromResume"]!.GetValue<bool>()));
        Assert.Equal(["What is a covering index?"], technical["followUps"]!.AsArray().Select(f => f!.GetValue<string>()));
        Assert.False(factory.Model.OutputsByTool.ContainsKey("get_work"));
        Assert.Contains("Kind of question: technical\nQuestion: How does an index help a query?\nA strong answer covers:\n- Fewer pages read", factory.Model.UserInputs.Last());
        Assert.DoesNotContain("Northwind", factory.Model.UserInputs.Last());

        // A question about the person's past: their resume's work is what it is written from, and gaps are listed.
        factory.Model.Answer = """{"answer":"At Northwind I rebuilt the payments ledger in C#. It was taking [how long before]. Afterwards processing time was 30% lower.","example":"ignored for a story","follow_ups":[]}""";
        prep = await (await client.PostAsJsonAsync(answerUrl, new { question = "Tell me about a time you made something faster." })).ReadJsonAsync();
        var story = prep["questions"]![1]!["answer"]!;
        Assert.True(story["fromResume"]!.GetValue<bool>());
        Assert.Equal("", story["example"]!.GetValue<string>());
        Assert.Equal(["[how long before]"], story["toFill"]!.AsArray().Select(f => f!.GetValue<string>()));
        Assert.Contains("Rebuilt the payments ledger in C#, cutting processing time by 30%.", factory.Model.OutputsByTool["get_work"]);
        Assert.DoesNotContain("avery@example.com", factory.Model.OutputsByTool["get_work"]);

        // A failure costs nothing; preparing again keeps the answers to questions that are still asked.
        var used = (await (await client.GetAsync("/api/v1/ai-budget")).ReadJsonAsync())["used"]!.GetValue<int>();
        factory.Model.Fail = true;
        try { await (await client.PostAsJsonAsync(answerUrl, new { question = "How does an index help a query?" })).AssertProblemAsync(HttpStatusCode.ServiceUnavailable, "ai_unavailable"); }
        finally { factory.Model.Fail = false; }
        Assert.Equal(used, (await (await client.GetAsync("/api/v1/ai-budget")).ReadJsonAsync())["used"]!.GetValue<int>());
        factory.Model.Answer = Prepared;
        var again = await (await client.PostAsync($"{Url}/{id}/prep", null)).ReadJsonAsync();
        Assert.Equal([true, true], again["questions"]!.AsArray().Select(q => q!["answer"] is not null));
    }

    [Fact]
    public async Task More_questions_more_topics_and_more_depth_are_added_to_what_is_there_and_checked_the_same_way()
    {
        var client = await factory.NewUserClientAsync();
        var other = await factory.NewUserClientAsync();
        await client.SetSkillsAsync("C#", "SQL Server");
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        var more = $"{Url}/{id}/prep/more";
        factory.Model.Fail = false;
        await (await client.PostAsJsonAsync(more, new { what = "questions" })).AssertProblemAsync(HttpStatusCode.Conflict, "no_preparation");

        factory.Model.Answer = """{"role_focus":"Backend work.","expectations":[],"topics":[{"topic":"SQL Server","priority":"high","profile_skill":"SQL Server","what_to_know":["Indexes"],"evidence":""}],"questions":[{"question":"How does an index help a query?","kind":"technical","topic":"SQL Server","good_answer":[]}],"stories":[]}""";
        Assert.Equal(HttpStatusCode.OK, (await client.PostAsync($"{Url}/{id}/prep", null)).StatusCode);
        await (await client.PostAsJsonAsync(more, new { what = "stories" })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        await (await client.PostAsJsonAsync(more, new { what = "questions", kind = "trivia" })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        await (await other.PostAsJsonAsync(more, new { what = "questions" })).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");

        // More questions of one kind: what is already there is not added twice, another kind is left out, and a topic is tied where it exists.
        factory.Model.Answer = """{"questions":[{"question":"how does an index help a query?","kind":"coding","topic":"","good_answer":[]},{"question":"Write a query for the top five customers.","kind":"coding","topic":"sql server","good_answer":["GROUP BY","ORDER BY with TOP"]},{"question":"Tell me about a conflict.","kind":"behavioral","topic":"","good_answer":[]}]}""";
        var prep = await (await client.PostAsJsonAsync(more, new { what = "questions", kind = "coding" })).ReadJsonAsync();
        Assert.Equal(["How does an index help a query?|technical|SQL Server", "Write a query for the top five customers.|coding|SQL Server"],
            prep["questions"]!.AsArray().Select(q => $"{q!["question"]!.GetValue<string>()}|{q["kind"]!.GetValue<string>()}|{q["topic"]!.GetValue<string>()}"));
        Assert.Contains("Kind of question wanted: coding", factory.Model.UserInputs.Last());
        // The writer is shown what is already there, and the person's skills, and nothing else about them.
        Assert.Contains("How does an index help a query?", factory.Model.OutputsByTool["get_existing"]);
        Assert.Contains("\"name\":\"C#\"", factory.Model.OutputsByTool["get_candidate"]);

        // More topics: the profile still decides what is known, and a topic already listed is not added again.
        factory.Model.Answer = """{"topics":[{"topic":"sql server","priority":"low","profile_skill":null,"what_to_know":[],"evidence":""},{"topic":"Banking payments","priority":"medium","profile_skill":"C#","what_to_know":["Idempotency"],"evidence":"banking client"},{"topic":"Docker","priority":"low","profile_skill":"Podman","what_to_know":[],"evidence":"made up"}]}""";
        prep = await (await client.PostAsJsonAsync(more, new { what = "topics" })).ReadJsonAsync();
        Assert.Equal(["SQL Server|refresh|", "Banking payments|strong|banking client", "Docker|learn|"],
            prep["topics"]!.AsArray().Select(t => $"{t!["topic"]!.GetValue<string>()}|{t["status"]!.GetValue<string>()}|{t["evidence"]!.GetValue<string>()}"));

        // Nothing new is said so, but it is still a run: the AI did the work and was paid for it. If it were free,
        // asking for more of a list that is already full would be a way to use the AI without limit.
        var used = (await (await client.GetAsync("/api/v1/ai-budget")).ReadJsonAsync())["used"]!.GetValue<int>();
        factory.Model.Answer = """{"topics":[{"topic":"Docker","priority":"low","profile_skill":null,"what_to_know":[],"evidence":""}]}""";
        await (await client.PostAsJsonAsync(more, new { what = "topics" })).AssertProblemAsync(HttpStatusCode.ServiceUnavailable, "ai_unavailable");
        Assert.Equal(used + 1, (await (await client.GetAsync("/api/v1/ai-budget")).ReadJsonAsync())["used"]!.GetValue<int>());

        // Going deeper on an explained topic adds points under the writer's own headings; asking again without "more" spends nothing.
        var explain = $"{Url}/{id}/prep/explain";
        factory.Model.Answer = """{"overview":"O.","points":[{"point":"x","explanation":"An index is a sorted copy of some columns.","example":"","say_it":""}],"mistakes":["One"]}""";
        await client.PostAsJsonAsync(explain, new { topic = "SQL Server" });
        used = (await (await client.GetAsync("/api/v1/ai-budget")).ReadJsonAsync())["used"]!.GetValue<int>();
        await client.PostAsJsonAsync(explain, new { topic = "SQL Server" });
        Assert.Equal(used, (await (await client.GetAsync("/api/v1/ai-budget")).ReadJsonAsync())["used"]!.GetValue<int>());
        factory.Model.Answer = """{"overview":"Ignored.","points":[{"point":"Indexes","explanation":"Repeated.","example":"","say_it":""},{"point":"Fragmentation and fill factor","explanation":"Pages split as rows are inserted.","example":"ALTER INDEX IX ON Orders REBUILD;","say_it":""}],"mistakes":["Two"]}""";
        prep = await (await client.PostAsJsonAsync(explain, new { topic = "SQL Server", more = true })).ReadJsonAsync();
        var detail = prep["topics"]![0]!["detail"]!;
        Assert.Equal(["Indexes", "Fragmentation and fill factor"], detail["points"]!.AsArray().Select(p => p!["point"]!.GetValue<string>()));
        Assert.Equal(("O.", "One|Two"), (detail["overview"]!.GetValue<string>(), string.Join('|', detail["mistakes"]!.AsArray().Select(m => m!.GetValue<string>()))));
        Assert.Contains("Already explained, do not repeat:\n- Indexes", factory.Model.UserInputs.Last());
        Assert.Equal(used + 1, (await (await client.GetAsync("/api/v1/ai-budget")).ReadJsonAsync())["used"]!.GetValue<int>());
    }
}
