using System.Text.Json.Nodes;
using CareerStudio.Modules.Learning.BusinessObjects;

namespace CareerStudio.UnitTests.Learning;

/// <summary>A lesson as the model returns it: every part present, absent ones null. Fictional content.</summary>
public static class SampleLesson
{
    private static string Step(int n, string kind, string extra) =>
        $$"""
        {"short":"Step {{n}}","kind":"{{kind}}","title":"Title {{n}}","body":["What happens at step {{n}}."],
         "callout":null,"changes":[{"sign":"~","text":"x changed"}],"scene":null,
         "code":{"code":"let x = 1;\nx = x + 1;\nconsole.log(x);","line":[2],"variables":[{"name":"x","value":"2","changed":true,"scope":null}],
                 "objects":[],"stack":["(file)"],"output":[],"queues":null},
         {{extra}}}
        """;

    public const string NoExtras = "\"predict\":null,\"exercise\":null";
    public const string Predict = "\"predict\":{\"question\":\"What prints?\",\"options\":[\"1\",\"2\"],\"answer\":1,\"why\":\"x is 2 by then.\"},\"exercise\":null";
    public const string Exercise =
        "\"predict\":null,\"exercise\":{\"task\":[\"Write double(n).\"],\"starter\":\"function double(n) {\\n}\",\"solution\":\"function double(n) {\\n  return n * 2;\\n}\"," +
        "\"tests\":[{\"name\":\"double(2) is 4\",\"expr\":\"double(2)\",\"expectedJson\":\"4\"},{\"name\":\"a list\",\"expr\":\"[double(1)]\",\"expectedJson\":\"[2]\"}],\"expectedOutput\":null,\"settleMs\":null}";

    public static string Json(string title = "Adding one to a variable") =>
        $$"""
        {"title":"{{title}}","summary":"What x = x + 1 does.","minutes":8,"level":"Beginner",
         "learn":[{"text":"Assignment replaces the value","atStep":2},{"text":"Reading before writing","atStep":3}],
         "steps":[{{Step(1, "problem", Predict)}},{{Step(2, "technique", NoExtras)}},{{Step(3, "technique", NoExtras)}},{{Step(4, "solution", NoExtras)}},
                  {{Step(5, "try", Exercise)}},{{Step(6, "recap", NoExtras)}}],
         "quiz":[{"question":"Q1?","options":["a","b"],"answer":0,"why":"Because."},{"question":"Q2?","options":["a","b"],"answer":1,"why":"Because."},
                 {"question":"Q3?","options":["a","b","c"],"answer":2,"why":"Because."}]}
        """;

    public static JsonObject Normalized() => LessonRules.Normalize(JsonNode.Parse(Json()), "javascript-adding-one", "js-values")!;
}
