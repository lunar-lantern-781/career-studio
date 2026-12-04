using System.Text.Json.Nodes;
using CareerStudio.Modules.Learning.BusinessObjects;
using CareerStudio.Modules.Learning.Managers;

namespace CareerStudio.UnitTests.Learning;

public class LessonRulesTests
{
    [Fact]
    public void A_well_formed_lesson_passes_and_is_stored_in_the_web_applications_shape()
    {
        var lesson = SampleLesson.Normalized();

        Assert.Empty(LessonRules.Problems(lesson));
        Assert.Equal(("javascript-adding-one", "js-values"), (lesson["slug"]!.GetValue<string>(), lesson["module"]!.GetValue<string>()));
        // Parts that are absent are left out, not stored as "none".
        var second = lesson["steps"]![1]!.AsObject();
        Assert.False(second.ContainsKey("callout") || second.ContainsKey("scene") || second.ContainsKey("predict") || second.ContainsKey("exercise"));
        Assert.False(second["code"]!.AsObject().ContainsKey("queues"));
        Assert.False(second["code"]!["variables"]![0]!.AsObject().ContainsKey("scope"));
        // A check's expected value is read from its text into a real value.
        var tests = lesson["steps"]![4]!["exercise"]!["tests"]!.AsArray();
        Assert.Equal(4, tests[0]!["expected"]!.GetValue<int>());
        Assert.Equal("[2]", tests[1]!["expected"]!.ToJsonString());
        Assert.False(tests[0]!.AsObject().ContainsKey("expectedJson"));

        // Headings are plain text: the marks that show code inside a paragraph are taken out of them, and left in paragraphs.
        var marked = JsonNode.Parse(SampleLesson.Json("Why `==` surprises"))!;
        marked["steps"]![0]!["title"] = "`x` changes";
        marked["steps"]![0]!["body"] = new JsonArray("Here `x` is code.");
        marked["learn"]![0]!["text"] = "What `=` does";
        var plain = LessonRules.Normalize(marked, "a", "b")!;
        Assert.Equal(("Why == surprises", "x changes", "What = does", "Here `x` is code."),
            (plain["title"]!.GetValue<string>(), plain["steps"]![0]!["title"]!.GetValue<string>(), plain["learn"]![0]!["text"]!.GetValue<string>(), plain["steps"]![0]!["body"]![0]!.GetValue<string>()));
    }

    [Fact]
    public void A_lesson_that_is_too_big_misshapen_or_misleading_is_refused()
    {
        JsonObject Changed(Action<JsonObject> change)
        {
            var lesson = SampleLesson.Normalized();
            change(lesson);
            return lesson;
        }
        string Problems(Action<JsonObject> change) => string.Join(" | ", LessonRules.Problems(Changed(change)));

        Assert.Contains("5 to 12 steps", Problems(l => { var s = l["steps"]!.AsArray(); while (s.Count > 3) s.RemoveAt(0); }));
        Assert.Contains("last step is the recap", Problems(l => l["steps"]![5]!["kind"] = "technique"));
        Assert.Contains("one or two paragraphs", Problems(l => l["steps"]![1]!["body"] = new JsonArray("a", "b", "c")));
        Assert.Contains("at most 340", Problems(l => l["steps"]![1]!["body"] = new JsonArray(new string('x', 341))));
        Assert.Contains("at most 16 lines", Problems(l => l["steps"]![1]!["code"]!["code"] = string.Join('\n', Enumerable.Repeat("x;", 17))));
        Assert.Contains("running line must be a line of the program", Problems(l => l["steps"]![1]!["code"]!["line"] = new JsonArray(9)));
        Assert.Contains("one of the two", Problems(l => l["steps"]![1]!.AsObject().Remove("code")));
        Assert.Contains("\"try\" step has an exercise", Problems(l => l["steps"]![4]!.AsObject().Remove("exercise")));
        Assert.Contains("cannot use a playground", Problems(l => l["steps"]![1]!["simulation"] = "load_balancer"));
        Assert.Contains("must not already be the solution", Problems(l => l["steps"]![4]!["exercise"]!["starter"] = l["steps"]![4]!["exercise"]!["solution"]!.GetValue<string>()));
        Assert.Contains("names its answer", Problems(l => l["steps"]![0]!["predict"]!["answer"] = 7));
        Assert.Contains("quiz 1", Problems(l => l["quiz"]![0]!["answer"] = 5));
        Assert.Contains("same position", Problems(l => { foreach (var q in l["quiz"]!.AsArray()) q!["answer"] = 0; }));
        Assert.Contains("3 to 20 minutes", Problems(l => l["minutes"] = 90));
        Assert.Contains("lower-case words", Problems(l => l["slug"] = "Not A Slug"));
        Assert.Contains("tied to a step", Problems(l => l["learn"]![0]!["atStep"] = 99));
        Assert.Null(LessonRules.Normalize(JsonNode.Parse("[1,2]"), "a", "b"));
    }

    [Fact]
    public void A_picture_of_a_system_is_checked_too()
    {
        var lesson = SampleLesson.Normalized();
        var step = lesson["steps"]![1]!.AsObject();
        step.Remove("code");
        step["scene"] = JsonNode.Parse("""{"stats":[],"nodes":[{"id":"u","label":"Users","kind":"people","col":0},{"id":"s","label":"Server","kind":"server","col":2,"state":"busy"}],"links":[{"from":"u","to":"s","flow":"heavy"}]}""");
        Assert.Empty(LessonRules.Problems(lesson));

        step["scene"]!["links"]![0]!["to"] = "nowhere";
        Assert.Contains(LessonRules.Problems(lesson), p => p.Contains("every line joins two different things"));
        step["scene"]!["links"]![0]!["to"] = "s";
        step["scene"]!["nodes"]![1]!["kind"] = "spaceship";
        Assert.Contains(LessonRules.Problems(lesson), p => p.Contains("known kind"));
    }

    [Fact]
    public void A_lessons_address_name_comes_from_its_title_and_is_never_one_already_taken()
    {
        Assert.Equal("javascript-adding-one-to-a-variable", LessonWriterManager.FreeSlug("javascript", "Adding one to a variable!", new HashSet<string>()));
        Assert.Equal("javascript-closures-2", LessonWriterManager.FreeSlug("javascript", "Closures", new HashSet<string> { "javascript-closures" }));
        Assert.Equal("javascript-lesson", LessonWriterManager.FreeSlug("javascript", "???", new HashSet<string>()));
        var longTitle = LessonWriterManager.FreeSlug("javascript", string.Join(' ', Enumerable.Repeat("extraordinarily", 12)), new HashSet<string>());
        Assert.True(longTitle.Length <= 80 && LessonRules.Slug().IsMatch(longTitle));
    }
}
