using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Jobs.DataObjects;
using CareerStudio.Modules.Profiles.BusinessObjects;

namespace CareerStudio.UnitTests.Jobs;

public class InterviewPrepRulesTests
{
    private const string Description = "Senior Backend Engineer for a banking client.\nYou will own the payments API: C#, ASP.NET Core and SQL Server.\nNice to have: Kubernetes.";
    private const string Lead = "Lead Engineer, Northwind (2021 to now)";

    private static readonly PrepFacts Facts = new("Lead Engineer", null, "senior",
        [
            new("C#", "language", SkillLevels.Expert, 10, false),
            new("SQL Server", "database", SkillLevels.Intermediate, 6, false),
            new("Azure", "cloud", SkillLevels.Intermediate, 3, true),
        ],
        [new(Lead, ["Rebuilt the payments ledger in C#, cutting processing time by 30%."])]);

    private static CheckedPrep Enforce(RawPrep raw) => InterviewPrepRules.Enforce(raw, Facts, Description, RelatedSkills.Default);
    private static RawPrepTopic Topic(string name, string? priority = "high", string? profileSkill = null, string? evidence = "") => new(name, priority, profileSkill, ["One thing", "Another thing"], evidence);

    [Fact]
    public void Whether_a_topic_is_known_is_decided_from_the_profile_not_by_the_writer()
    {
        var prep = Enforce(new RawPrep("You will own the payments API.", [], [
            Topic("C#", profileSkill: null),                          // in the profile as expert, whatever the writer said
            Topic("SQL Server", profileSkill: "SQL Server"),          // in the profile at an ordinary level
            Topic("Azure", "medium", "Azure"),                        // a top strength
            Topic("Kubernetes", "low", profileSkill: "C#"),           // the writer points at a skill that is there...
            Topic("Kafka", "medium", profileSkill: "Apache Kafka"),   // ...and at one that is not
        ], [], []));

        var rows = prep.Topics.Select(t => $"{t.Topic}|{t.Priority}|{t.Status}|{t.ProfileSkill}").ToArray();
        // High first; within a priority, what is not known comes before what is.
        Assert.Equal(["SQL Server|high|refresh|SQL Server", "C#|high|strong|C#", "Kafka|medium|learn|", "Azure|medium|strong|Azure", "Kubernetes|low|strong|C#"], rows);
    }

    [Fact]
    public void Evidence_must_be_in_the_description_and_a_story_must_be_about_a_position_in_the_resume()
    {
        var prep = Enforce(new RawPrep("Focus.",
            [new("Payments API", "You would own it.", "own the  payments API"), new("Leadership", "You would lead.", "lead a team of ten"), new("", "No area.", ""), new("Payments API", "Said twice.", "")],
            [Topic("C#", evidence: "C#, ASP.NET Core"), Topic("Docker", evidence: "Docker and containers")],
            [],
            [new("Payments API", Lead, "Tell how you rebuilt the ledger."), new("Leadership", "CTO, Initech (2010 to 2015)", "Tell how you ran the company."), new("Empty", Lead, " ")]));

        Assert.Equal([("Payments API", "own the payments API"), ("Leadership", "")], prep.Expectations.Select(e => (e.Area, e.Evidence)));
        Assert.Equal(["", "C#, ASP.NET Core"], prep.Topics.Select(t => t.Evidence)); // Docker (to learn) sorts first; its made-up evidence is dropped
        // Only the story about work the resume really has is kept.
        Assert.Equal([(Lead, "Tell how you rebuilt the ledger.")], prep.Stories.Select(s => (s.FromWork, s.Prompt)));
    }

    [Fact]
    public void Questions_are_cleaned_tied_to_real_topics_and_everything_is_cut_to_size()
    {
        var prep = Enforce(new RawPrep(new string('f', 900), [],
            Enumerable.Range(0, 20).Select(i => Topic($"Topic {i}")).Append(Topic("C#")).Prepend(Topic("  c#  ")).ToList(),
            [
                new("How does an index seek differ\n from a scan?", "technical", "c#", ["Point one", "point one", "", "Point two"]),
                new("Tell me about a hard bug.", "storytelling", "Not a topic", [new string('x', 400)]),
                new("  ", "technical", "", []),
                new("How does an index seek differ from a scan?", "coding", "", []),
                .. Enumerable.Range(0, 20).Select(i => new RawPrepQuestion($"Question {i}?", "coding", "", [])),
            ], []));

        Assert.Equal(InterviewPrepRules.MaxRoleFocus + 1, prep.RoleFocus.Length);
        Assert.Equal(InterviewPrepRules.MaxTopics, prep.Topics.Count);
        Assert.Single(prep.Topics, t => t.Topic.Equals("c#", StringComparison.OrdinalIgnoreCase)); // the same skill twice is one topic
        Assert.Equal(InterviewPrepRules.MaxQuestions, prep.Questions.Count);
        var first = prep.Questions[0];
        Assert.Equal(("How does an index seek differ from a scan?", "technical", "c#"), (first.Question, first.Kind, first.Topic));
        Assert.Equal(["Point one", "Point two"], first.GoodAnswer);
        // An unknown kind becomes "technical", a topic that is not one of the topics is dropped, a long point is cut.
        var second = prep.Questions[1];
        Assert.Equal(("technical", ""), (second.Kind, second.Topic));
        Assert.Equal(InterviewPrepRules.MaxPoint + 1, second.GoodAnswer[0].Length);
    }

    [Fact]
    public void Without_ai_the_requirements_of_an_analysis_become_the_topics()
    {
        var prep = Enforce(InterviewPrepRules.Basic([
            new RequirementDto("Kubernetes", "nice", "missing", null, "Nice to have: Kubernetes"),
            new RequirementDto("C#", "must", "have", "C#", "C#, ASP.NET Core"),
            new RequirementDto("ASP.NET Core", "must", "missing", null, ""),
        ]));

        Assert.Equal(["ASP.NET Core|high|learn", "C#|high|strong", "Kubernetes|medium|learn"], prep.Topics.Select(t => $"{t.Topic}|{t.Priority}|{t.Status}"));
        Assert.Equal(("", 0, 0, 0), (prep.RoleFocus, prep.Expectations.Count, prep.Questions.Count, prep.Stories.Count));
        Assert.All(prep.Topics, t => Assert.Empty(t.WhatToKnow));
    }

    [Fact]
    public void The_person_is_described_to_the_agent_without_a_name_or_contact_details()
    {
        var json = InterviewPrepAgent.CandidateJson(Facts);
        Assert.Contains("\"name\":\"C#\",\"level\":\"expert\",\"years\":10", json);
        Assert.Contains("\"top_strength\":true", json);
        Assert.Contains("Rebuilt the payments ledger", json);
        Assert.DoesNotContain("full_name", json);
        Assert.DoesNotContain("email", json);
    }

    [Fact]
    public void An_explanation_keeps_the_topics_own_points_keeps_code_line_by_line_and_is_cut_to_size()
    {
        var topic = new PrepTopicDto("Performance tuning", "high", "refresh", "SQL Server", ["Reading an execution plan", "When an index seek becomes a scan"], "");
        var detail = TopicExplainRules.Enforce(new RawTopicDetail(" Why it matters. ",
            [
                new("Plans", "An execution plan shows how the engine will run the query.\nRead it right to left.", "SET STATISTICS IO ON;\nSELECT *\n  FROM Orders\n WHERE Id = 42;", "I start with the actual plan."),
                new("Renamed by the writer", new string('e', 2500), "", ""),
                new("An extra one the writer added", "It has an explanation.", "", ""),
                new("Nothing said", "   ", "code", "x"),
                null,
            ],
            ["Guessing before measuring", "guessing before measuring", "", "Two", "Three", "Four"]), topic, "test-model", new DateTime(2026, 12, 8, 10, 0, 0));

        Assert.Equal("Why it matters.", detail.Overview);
        // The first two take the topic's own wording; a third the writer added keeps its own heading; an empty one is dropped.
        Assert.Equal(["Reading an execution plan", "When an index seek becomes a scan", "An extra one the writer added"], detail.Points.Select(p => p.Point));
        Assert.Equal("SET STATISTICS IO ON;\nSELECT *\n  FROM Orders\n WHERE Id = 42;", detail.Points[0].Example);
        Assert.Contains("\n", detail.Points[0].Explanation);
        Assert.Equal(TopicExplainRules.MaxExplanation + 1, detail.Points[1].Explanation.Length);
        Assert.Equal(["Guessing before measuring", "Two", "Three"], detail.Mistakes);
        Assert.Equal(("test-model", DateTimeKind.Utc), (detail.Model, detail.CreatedAt.Kind));
    }

    [Fact]
    public void An_explanation_with_nothing_in_it_is_a_failure_and_the_job_is_sent_without_the_person()
    {
        var topic = new PrepTopicDto("Kafka", "medium", "learn", null, [], "");
        Assert.Throws<CareerStudio.Modules.Ai.ExternalServices.AiProviderException>(() => TopicExplainRules.Enforce(new RawTopicDetail("Overview", [new("P", "", "", "")], []), topic, null, DateTime.UtcNow));

        var input = TopicExplainAgent.UserInput("Backend Engineer", new string('d', 5000), topic, "senior", TopicExplainRules.LevelWords("learn"));
        Assert.Contains("Topic: Kafka", input);
        Assert.Contains("Points to explain:\n(none given: choose them)", input);
        Assert.Contains("new to it", input);
        Assert.Contains("[The rest of the description was left out for length.]", input);
        Assert.True(input.Length < 3600);
        Assert.Contains("well: go deep", TopicExplainRules.LevelWords("strong"));
    }

    [Fact]
    public void A_full_answer_is_cleaned_and_a_story_about_the_person_lists_its_gaps_and_has_no_code()
    {
        var technical = new PrepQuestionDto("How does an index help?", "technical", "SQL Server", ["Fewer pages read"]);
        var answer = QuestionAnswerRules.Enforce(new RawQuestionAnswer(" An index lets the engine seek.\nIt costs writes. ", "CREATE INDEX IX ON Orders (CustomerId);\n  -- then check the plan", ["What is a covering index?", "what is a covering index?", "", "Two?", "Three?", "Four?"]), technical, "test-model", new DateTime(2026, 12, 8));
        Assert.Equal("An index lets the engine seek.\nIt costs writes.", answer.Answer);
        Assert.Equal("CREATE INDEX IX ON Orders (CustomerId);\n  -- then check the plan", answer.Example);
        Assert.Equal(["What is a covering index?", "Two?", "Three?"], answer.FollowUps);
        Assert.Equal((false, 0, "test-model"), (answer.FromResume, answer.ToFill.Count, answer.Model));

        var behavioral = new PrepQuestionDto("Tell me about an outage.", "behavioral", "", []);
        var story = QuestionAnswerRules.Enforce(new RawQuestionAnswer("At Northwind the ledger failed [what time of day]. I led the fix with [who else was involved]. It took [how long], and [who else was involved] wrote it up.", "some code", []), behavioral, null, DateTime.UtcNow);
        Assert.True(story.FromResume);
        Assert.Equal("", story.Example);
        Assert.Equal(["[what time of day]", "[who else was involved]", "[how long]"], story.ToFill);

        Assert.Throws<CareerStudio.Modules.Ai.ExternalServices.AiProviderException>(() => QuestionAnswerRules.Enforce(new RawQuestionAnswer("  ", "x", []), technical, null, DateTime.UtcNow));
        Assert.Equal(QuestionAnswerRules.MaxAnswer + 1, QuestionAnswerRules.Enforce(new RawQuestionAnswer(new string('a', 5000), "", []), technical, null, DateTime.UtcNow).Answer.Length);
    }

    [Fact]
    public void The_answer_writer_is_told_the_question_its_kind_and_what_a_good_answer_covers()
    {
        var input = QuestionAnswerAgent.UserInput("Backend Engineer", Description, new PrepQuestionDto("How does an index help?", "technical", "SQL Server", ["Fewer pages read", "Costs on write"]), "senior", TopicExplainRules.LevelWords("refresh"));
        Assert.Contains("Kind of question: technical\nQuestion: How does an index help?\nA strong answer covers:\n- Fewer pages read\n- Costs on write", input);
        Assert.Contains("How well the candidate knows the topic: has used it", input);
        Assert.DoesNotContain("How well", QuestionAnswerAgent.UserInput("T", Description, new PrepQuestionDto("Q?", "role", "", []), null, null));
    }
}
