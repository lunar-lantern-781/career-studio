using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace CareerStudio.Modules.Learning.BusinessObjects;

/// <summary>
/// What a lesson must be before it is stored. The same limits as the web application's own check
/// (apps/web/src/lib/learn/course.ts, stepLessonProblems), kept here too because what the model returns is
/// not trusted and the web application is not the only thing that could call the API. A lesson is small by
/// rule: few steps, short paragraphs, small pictures and programs.
/// </summary>
public static partial class LessonRules
{
    public const int MinSteps = 5, MaxSteps = 12, MaxParagraphs = 2, MaxParagraph = 340, MaxTitle = 60, MaxShort = 14;
    public const int MaxLabel = 16, MaxNote = 18, MaxNodes = 9, MaxCallout = 220, MaxCodeLines = 16, MaxCodeWidth = 62, MaxJson = 60_000;

    private static readonly string[] StepKinds = ["problem", "solution", "technique", "try", "recap"];
    private static readonly string[] NodeKinds = ["people", "browser", "dns", "cdn", "balancer", "gateway", "server", "service", "database", "cache", "queue", "zone"];
    private static readonly string[] NodeStates = ["ok", "busy", "down", "idle", "new"];
    private static readonly string[] Flows = ["request", "heavy", "probe", "blocked", "copy"];

    [GeneratedRegex("^[a-z0-9]+(-[a-z0-9]+)*$")]
    public static partial Regex Slug();

    /// <summary>
    /// Turns the model's answer into the lesson as it is stored: nulls dropped (the lesson shape leaves a
    /// part out, it does not say "none"), each check's expected value read from its text, and the place
    /// the lesson belongs filled in. Returns null when the answer is not an object.
    /// </summary>
    public static JsonObject? Normalize(JsonNode? raw, string slug, string module)
    {
        if (raw is not JsonObject lesson) return null;
        var clean = (JsonObject)Strip(lesson)!;
        clean["slug"] = slug;
        clean["module"] = module;
        // Headings and names are shown as plain text: the backticks that mark code in a paragraph would show as they are.
        static void Plain(JsonObject o, string key)
        {
            if (o[key] is JsonValue v && v.TryGetValue<string>(out var text)) o[key] = text.Replace("`", "");
        }
        Plain(clean, "title");
        Plain(clean, "summary");
        foreach (var goal in (clean["learn"] as JsonArray ?? []).OfType<JsonObject>()) Plain(goal, "text");
        foreach (var step in clean["steps"] as JsonArray ?? [])
        {
            if (step is not JsonObject s) continue;
            Plain(s, "title");
            Plain(s, "short");
            if (s["code"] is JsonObject code && code["line"] is JsonArray { Count: 0 }) code.Remove("line");
            if (s["exercise"]?["tests"] is not JsonArray tests) continue;
            foreach (var test in tests.OfType<JsonObject>())
            {
                var text = test["expectedJson"] is JsonValue v && v.TryGetValue<string>(out var t) ? t : "null";
                test.Remove("expectedJson");
                try { test["expected"] = JsonNode.Parse(text); }
                catch (JsonException) { test["expected"] = text; }
            }
        }
        return clean;
    }

    private static JsonNode? Strip(JsonNode? node) => node switch
    {
        JsonObject o => new JsonObject(o.Where(p => p.Value is not null).Select(p => KeyValuePair.Create(p.Key, Strip(p.Value)))),
        JsonArray a => new JsonArray(a.Select(Strip).ToArray()),
        null => null,
        _ => node.DeepClone(),
    };

    /// <summary>What is wrong with a lesson; empty when it may be stored.</summary>
    public static IReadOnlyList<string> Problems(JsonObject lesson)
    {
        var problems = new List<string>();
        void Need(bool ok, string what) { if (!ok) problems.Add(what); }
        static string Text(JsonNode? n) => n is JsonValue v && v.TryGetValue<string>(out var s) ? s : "";
        static int Number(JsonNode? n) => n is JsonValue v && v.TryGetValue<int>(out var i) ? i : int.MinValue;
        static List<JsonObject> Items(JsonNode? n) => n is JsonArray a ? a.OfType<JsonObject>().ToList() : [];
        static List<string> Strings(JsonNode? n) => n is JsonArray a ? a.Select(Text).ToList() : [];

        Need(lesson.ToJsonString().Length <= MaxJson, "the lesson is too large");
        Need(Slug().IsMatch(Text(lesson["slug"])) && Slug().IsMatch(Text(lesson["module"])), "the lesson needs a name and a module made of lower-case words joined by hyphens");
        Need(Text(lesson["title"]).Trim().Length is > 0 and <= 80 && Text(lesson["summary"]).Trim().Length is > 0 and <= 240, "a title and a one-sentence summary are required");
        Need(Number(lesson["minutes"]) is >= 3 and <= 20, "a lesson is 3 to 20 minutes");
        Need(Text(lesson["level"]) is "Beginner" or "Intermediate", "the level is Beginner or Intermediate");

        var steps = Items(lesson["steps"]);
        Need(steps.Count is >= MinSteps and <= MaxSteps, $"{MinSteps} to {MaxSteps} steps");
        Need(steps.Count > 0 && Text(steps[^1]["kind"]) == "recap", "the last step is the recap");
        var learn = Items(lesson["learn"]);
        Need(learn.Count >= 2 && learn.All(l => Text(l["text"]).Trim().Length > 0 && Number(l["atStep"]) >= 1 && Number(l["atStep"]) <= steps.Count), "two or more things to learn, each tied to a step");

        for (var i = 0; i < steps.Count; i++)
        {
            var step = steps[i];
            var at = $"step {i + 1}";
            var kind = Text(step["kind"]);
            Need(StepKinds.Contains(kind), $"{at}: an unknown kind of step");
            Need(Text(step["title"]).Trim().Length is > 0 and <= MaxTitle, $"{at}: a title of at most {MaxTitle} characters");
            Need(Text(step["short"]).Trim().Length is > 0 and <= MaxShort, $"{at}: a timeline name of at most {MaxShort} characters");
            var body = Strings(step["body"]);
            Need(body.Count is >= 1 and <= MaxParagraphs && body.All(p => p.Trim().Length is > 0 and <= MaxParagraph), $"{at}: one or two paragraphs of at most {MaxParagraph} characters");
            Need(step["callout"] is null || (Text(step["callout"]!["kind"]) is "key" or "watch" or "know" && Text(step["callout"]!["text"]).Length is > 0 and <= MaxCallout), $"{at}: a callout of a known kind and at most {MaxCallout} characters");
            Need(Items(step["changes"]).All(c => Text(c["sign"]) is "+" or "-" or "~" && Text(c["text"]).Trim().Length is > 0 and <= 80), $"{at}: each change is added, removed or changed, in a few words");
            // The hand-built playgrounds are not something a written lesson may ask for.
            Need(step["simulation"] is null, $"{at}: a written lesson cannot use a playground");
            Need((kind == "try") == (step["exercise"] is not null), $"{at}: a \"try\" step has an exercise, and only a \"try\" step has one");
            Need((step["scene"] is null) != (step["code"] is null), $"{at}: a step has a picture of a system or a program, one of the two");

            if (step["predict"] is JsonObject predict)
            {
                var options = Strings(predict["options"]);
                Need(options.Count is >= 2 and <= 4 && options.Distinct().Count() == options.Count && options.All(o => o.Length is > 0 and <= 80), $"{at}: a prediction has two to four different options");
                Need(Number(predict["answer"]) >= 0 && Number(predict["answer"]) < options.Count && Text(predict["why"]).Trim().Length > 0 && Text(predict["question"]).Trim().Length > 0, $"{at}: a prediction asks, names its answer and says why");
            }
            if (step["exercise"] is JsonObject exercise)
            {
                Need(Strings(exercise["task"]).Count >= 1 && Text(exercise["starter"]).Trim().Length > 0 && Text(exercise["solution"]).Trim().Length > 0, $"{at}: an exercise has a task, starting code and a solution");
                Need(Text(exercise["starter"]).Length <= 2000 && Text(exercise["solution"]).Length <= 2000, $"{at}: the exercise's code is too long");
                Need(Text(exercise["starter"]).Trim() != Text(exercise["solution"]).Trim(), $"{at}: the starting code must not already be the solution");
                var tests = Items(exercise["tests"]);
                Need(tests.Count + Strings(exercise["expectedOutput"]).Count > 0 && tests.Count <= 8, $"{at}: an exercise has one to eight things to check");
                Need(tests.All(t => Text(t["name"]).Trim().Length > 0 && Text(t["expr"]).Trim().Length is > 0 and <= 300 && t.ContainsKey("expected")), $"{at}: each check has a name, an expression and the value expected");
            }
            if (step["code"] is JsonObject code)
            {
                var lines = Text(code["code"]).Split('\n');
                Need(Text(code["code"]).Trim().Length > 0 && lines.Length <= MaxCodeLines && lines.All(l => l.Length <= MaxCodeWidth), $"{at}: a program of at most {MaxCodeLines} lines of {MaxCodeWidth} characters");
                var running = code["line"] is JsonArray a ? a.Select(Number).ToList() : code["line"] is null ? [] : [Number(code["line"])];
                Need(running.All(n => n >= 1 && n <= lines.Length), $"{at}: the running line must be a line of the program");
                Need(Strings(code["output"]).Count <= 12 && Items(code["variables"]).Count <= 8 && Items(code["objects"]).Count <= 5 && Strings(code["stack"]).Count <= 6, $"{at}: too much is shown beside the program");
            }
            if (step["scene"] is JsonObject scene)
            {
                var nodes = Items(scene["nodes"]);
                var ids = nodes.Select(n => Text(n["id"])).ToList();
                Need(nodes.Count is >= 1 and <= MaxNodes && ids.Distinct().Count() == ids.Count && ids.All(id => id.Length > 0), $"{at}: one to {MaxNodes} things in the picture, each with its own id");
                Need(nodes.All(n => Text(n["label"]).Length is > 0 and <= MaxLabel && Text(n["note"]).Length <= MaxNote && NodeKinds.Contains(Text(n["kind"]))
                    && Number(n["col"]) is >= 0 and <= 4 && (n["state"] is null || NodeStates.Contains(Text(n["state"])))), $"{at}: every thing in the picture has a short label, a known kind and a column from 0 to 4");
                Need(Enumerable.Range(0, 5).All(col => nodes.Count(n => Number(n["col"]) == col) <= 4), $"{at}: at most four things in a column");
                Need(Items(scene["links"]).All(l => ids.Contains(Text(l["from"])) && ids.Contains(Text(l["to"])) && Text(l["from"]) != Text(l["to"]) && (l["flow"] is null || Flows.Contains(Text(l["flow"])))), $"{at}: every line joins two different things that are in the picture");
                Need(Items(scene["stats"]).Count <= 5, $"{at}: at most five numbers along the top");
            }
        }

        var quiz = Items(lesson["quiz"]);
        Need(quiz.Count is >= 2 and <= 4, "two to four quiz questions");
        foreach (var (q, i) in quiz.Select((q, i) => (q, i)))
        {
            var options = Strings(q["options"]);
            Need(Text(q["question"]).Trim().Length > 0 && options.Count is >= 2 and <= 4 && options.Distinct().Count() == options.Count, $"quiz {i + 1}: a question with two to four different options");
            Need(Number(q["answer"]) >= 0 && Number(q["answer"]) < options.Count && Text(q["why"]).Trim().Length > 0, $"quiz {i + 1}: the answer must be one of the options, with why");
        }
        Need(quiz.Count < 3 || quiz.Select(q => Number(q["answer"])).Distinct().Count() > 1, "the right answers must not all be in the same position");
        return problems;
    }
}
