using CareerStudio.Modules.Templates.BusinessObjects;
using CareerStudio.Modules.Resumes.BusinessObjects;
using static CareerStudio.UnitTests.Resumes.TestContent;

namespace CareerStudio.UnitTests.Resumes;

public class DesignRulesTests
{
    private static ResumeDesign Valid() => TemplateCatalog.BuiltIn[0].Defaults.Clone();

    [Fact]
    public void Built_in_templates_are_valid()
    {
        foreach (var t in TemplateCatalog.BuiltIn)
            Assert.True(DesignRules.Validate(DesignRules.Normalize(t.Defaults, new ResumeContent())).IsValid, t.Key);
    }

    [Fact]
    public void Default_template_is_the_compact_preset_from_the_spec()
    {
        var d = TemplateCatalog.BuiltIn.Single(t => t.Key == TemplateCatalog.DefaultKey).Defaults;
        Assert.Equal((9, 10, 0.6, "letter", 2), (d.BodyPt, d.HeadingPt, d.MarginsIn, d.PaperSize, d.PageTarget));
    }

    [Theory]
    [InlineData(8.5, 10, 0.6, 1.0)]   // body below 9
    [InlineData(12.5, 10, 0.6, 1.0)]  // body above 12
    [InlineData(9, 9.5, 0.6, 1.0)]    // heading below 10
    [InlineData(9, 14.5, 0.6, 1.0)]   // heading above 14
    [InlineData(9, 10, 0.45, 1.0)]    // margin below 0.5
    [InlineData(9, 10, 1.05, 1.0)]    // margin above 1
    [InlineData(9, 10, 0.6, 0.95)]    // line spacing below 1.0
    [InlineData(9, 10, 0.6, 1.35)]    // line spacing above 1.3
    [InlineData(double.NaN, 10, 0.6, 1.0)]
    public void Rejects_out_of_range_values(double body, double heading, double margins, double spacing)
    {
        var d = Valid();
        (d.BodyPt, d.HeadingPt, d.MarginsIn, d.LineSpacing) = (body, heading, margins, spacing);
        Assert.False(DesignRules.Validate(DesignRules.Normalize(d, new ResumeContent())).IsValid);
    }

    [Theory]
    [InlineData(9, 10, 0.5, 1.0)]
    [InlineData(12, 14, 1.0, 1.3)]
    public void Accepts_range_boundaries(double body, double heading, double margins, double spacing)
    {
        var d = Valid();
        (d.BodyPt, d.HeadingPt, d.MarginsIn, d.LineSpacing) = (body, heading, margins, spacing);
        Assert.True(DesignRules.Validate(DesignRules.Normalize(d, new ResumeContent())).IsValid);
    }

    [Theory]
    [InlineData("Comic Sans MS")]
    [InlineData("arial")]
    [InlineData("")]
    public void Font_must_be_on_the_allowlist(string font)
    {
        var d = Valid();
        d.FontFamily = font;
        Assert.Contains("design.fontFamily", DesignRules.Validate(d).ToDictionary().Keys);
    }

    [Theory]
    [InlineData("red")]
    [InlineData("#12345")]
    [InlineData("#12345G")]
    [InlineData("url(javascript:1)")]
    public void Accent_colour_must_be_hex(string color)
    {
        var d = Valid();
        d.AccentColor = color;
        Assert.Contains("design.accentColor", DesignRules.Validate(d).ToDictionary().Keys);
    }

    [Theory]
    [InlineData(0)]
    [InlineData(3)]
    public void Page_target_is_one_two_or_flexible(int target)
    {
        var d = Valid();
        d.PageTarget = target;
        Assert.False(DesignRules.Validate(d).IsValid);
        d.PageTarget = null;
        Assert.True(DesignRules.Validate(d).IsValid);
    }

    [Fact]
    public void Normalize_snaps_to_steps()
    {
        var d = Valid();
        (d.BodyPt, d.MarginsIn, d.LineSpacing) = (10.3, 0.62, 1.13);
        var n = DesignRules.Normalize(d, new ResumeContent());
        Assert.Equal((10.5, 0.6, 1.15), (n.BodyPt, n.MarginsIn, n.LineSpacing));
    }

    [Fact]
    public void Section_order_is_reconciled_with_sections_present()
    {
        var a = Section("summary");
        var b = Section("skills");
        var c = Section("experience");
        var content = Doc(a, b, c);
        var d = Valid();
        d.SectionOrder = [c.Id, "sec_deleted", a.Id, c.Id];

        var n = DesignRules.Normalize(d, content);

        Assert.Equal([c.Id, a.Id, b.Id], n.SectionOrder);
        Assert.Equal([c.Id, a.Id, b.Id], DesignRules.OrderedSections(content, d).Select(s => s.Id));
    }
}

public class ContentJsonTests
{
    [Fact]
    public void Round_trips_content_with_unicode()
    {
        var doc = Doc(Section("experience", Role("Ingénieur", "Société Générale — 東京", "2020-01", "2021-01").WithBullets("Réduit les coûts de 30 % 🚀")));
        var json = ContentJson.Serialize(doc);
        var back = ContentJson.DeserializeContent(json);
        Assert.Equal(json, ContentJson.Serialize(back));
        Assert.Contains("\"schemaVersion\":1", json);
        Assert.Contains("\"fullName\"", json);
    }

    [Fact]
    public void Content_without_schema_version_is_read_as_current()
    {
        var back = ContentJson.DeserializeContent("""{"contact":{"fullName":"Avery Example"},"sections":[]}""");
        Assert.Equal(ResumeContent.CurrentSchemaVersion, back.SchemaVersion);
        Assert.Equal("Avery Example", back.Contact.FullName);
    }

    [Fact]
    public void Refuses_content_from_a_newer_schema() =>
        Assert.Throws<System.Text.Json.JsonException>(() => ContentJson.DeserializeContent("""{"schemaVersion":2,"sections":[]}"""));
}
