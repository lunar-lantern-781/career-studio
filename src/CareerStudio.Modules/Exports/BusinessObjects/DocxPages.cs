using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;

namespace CareerStudio.Modules.Exports.BusinessObjects;

/// <summary>
/// Estimates how many pages a person's own Word file fills. The count Word stores in a file is often stale
/// (commonly "1" whatever the length), and the file cannot be laid out here exactly, so the estimate is made
/// from what the file says: its page size and margins, and for each paragraph its text, font size, indents,
/// line spacing and the space around it. Letter widths are those of Arial, which is close for the plain fonts
/// resumes use. It is an estimate: tables with several columns, images and unusual fonts are not allowed for.
/// A file that fills its pages comes out a little over a whole number, so a small excess does not count as a new page.
/// </summary>
public static class DocxPages
{
    public static int? Estimate(WordprocessingDocument doc) =>
        Measure(doc) is { } size ? Math.Clamp((int)Math.Ceiling(size.Height / size.PageHeight - 0.1), 1, 20) : null;

    /// <param name="Height">The estimated height of all the text, in points.</param>
    /// <param name="PageHeight">The height of the text area of one page.</param>
    /// <param name="Line">The height of a typical line of body text.</param>
    public sealed record Size(double Height, double PageHeight, double Line);

    /// <summary>
    /// About how many characters fit on two lines of a bullet point in this file, from its page width, the
    /// indent of its longer paragraphs and their font size. Null when the file has no such paragraphs.
    /// </summary>
    public static int? TwoLineChars(WordprocessingDocument doc)
    {
        var body = doc.MainDocumentPart?.Document?.Body;
        if (body is null) return null;
        var section = body.Descendants<SectionProperties>().LastOrDefault();
        var size = section?.GetFirstChild<PageSize>();
        var margin = section?.GetFirstChild<PageMargin>();
        var textWidth = ((size?.Width?.Value ?? 12240u) - (double)(margin?.Left?.Value ?? 1440u) - (margin?.Right?.Value ?? 1440u)) / 20.0;
        var defaults = doc.MainDocumentPart!.StyleDefinitionsPart?.Styles?.DocDefaults?.RunPropertiesDefault?.RunPropertiesBaseStyle;
        var defaultSize = double.TryParse(defaults?.FontSize?.Val?.Value, out var half) ? half / 2 : 10;
        var calibri = defaults?.RunFonts?.Ascii?.Value is { } name ? name.Contains("Calibri", StringComparison.OrdinalIgnoreCase) : defaults?.RunFonts?.AsciiTheme is not null;

        var counts = new List<int>();
        foreach (var paragraph in body.Descendants<Paragraph>())
        {
            if (string.Concat(paragraph.Descendants<Text>().Select(t => t.Text)).Length < 100) continue;
            var indent = paragraph.ParagraphProperties?.Indentation;
            var indents = ((double.TryParse(indent?.Left?.Value ?? indent?.Start?.Value, out var l) ? l : 0) + (double.TryParse(indent?.Right?.Value ?? indent?.End?.Value, out var r) ? r : 0)) / 20;
            var run = paragraph.Descendants<Run>().Where(x => x.Elements<Text>().Any(t => t.Text.Trim().Length > 3)).OrderByDescending(x => x.InnerText.Length).FirstOrDefault();
            var runSize = double.TryParse(run?.RunProperties?.FontSize?.Val?.Value, out var s) ? s / 2 : defaultSize;
            var font = run?.RunProperties?.RunFonts?.Ascii?.Value is { } runFont ? (runFont.Contains("Calibri", StringComparison.OrdinalIgnoreCase) ? "Calibri" : "Arial") : calibri ? "Calibri" : "Arial";
            counts.Add(PageFit.TwoLineChars(font, runSize, Math.Max(textWidth - indents, 72)));
        }
        if (counts.Count == 0) return null;
        counts.Sort();
        return counts[counts.Count / 2];
    }

    /// <summary>How many more lines of body text the last of <paramref name="pages"/> pages could hold, by the estimate. Negative when it runs over.</summary>
    public static int FreeLines(WordprocessingDocument doc, int pages) =>
        Measure(doc) is { } size ? (int)Math.Floor((pages * size.PageHeight - size.Height) / size.Line) : 0;

    /// <summary>
    /// Closes most of the gap at the foot of the last page of a tailored copy by adding a little space after
    /// each paragraph of text. How much room there is comes from the estimate, so it stops a few lines short of
    /// the full gap and adds at most a few points anywhere: an error in the estimate must not push a line onto
    /// a new page, which would be worse than a small gap.
    /// </summary>
    /// <returns>The points of space added in total.</returns>
    public static double Fill(WordprocessingDocument copy, int pages)
    {
        if (Measure(copy) is not { } now) return 0;
        // Held back: a line and a half, and one two-hundredth of the length for what the estimate cannot see.
        // (On the file this was written for, Word's own layout differed from the estimate by about a point in 1,300.)
        var gap = pages * now.PageHeight - now.Height - 1.5 * now.Line - 0.005 * now.Height;
        var paragraphs = copy.MainDocumentPart!.Document!.Body!.Descendants<Paragraph>()
            .Where(p => p.Descendants<Text>().Any(t => t.Text.Trim().Length > 0) && !p.Ancestors<Table>().Any()).ToList();
        if (gap <= 0 || paragraphs.Count < 5) return 0;

        const double most = 3; // points added after any one paragraph
        var each = Math.Min(gap / paragraphs.Count, most);
        var twips = (int)Math.Floor(each * 20);
        if (twips <= 0) return 0;
        foreach (var paragraph in paragraphs)
        {
            var properties = paragraph.ParagraphProperties ??= new ParagraphProperties();
            var spacing = properties.SpacingBetweenLines ??= new SpacingBetweenLines();
            // Space written on the paragraph itself is added to; space that comes from its style is left to the style.
            var current = int.TryParse(spacing.After?.Value, out var after) ? after : (int?)null;
            if (current is null && spacing.After is null && ResolvedAfter(copy, paragraph) is { } inherited) current = inherited;
            spacing.After = ((current ?? 0) + twips).ToString();
            spacing.AfterAutoSpacing = null;
        }
        return twips / 20.0 * paragraphs.Count;
    }

    private static int? ResolvedAfter(WordprocessingDocument doc, Paragraph paragraph)
    {
        var styles = doc.MainDocumentPart?.StyleDefinitionsPart?.Styles;
        var id = paragraph.ParagraphProperties?.ParagraphStyleId?.Val?.Value;
        for (var depth = 0; depth < 10; depth++)
        {
            var style = id is null
                ? styles?.Elements<Style>().FirstOrDefault(s => s.Type?.Value == StyleValues.Paragraph && s.Default?.Value == true)
                : styles?.Elements<Style>().FirstOrDefault(s => s.StyleId?.Value == id);
            if (style is null) break;
            if (int.TryParse(style.StyleParagraphProperties?.SpacingBetweenLines?.After?.Value, out var after)) return after;
            if (id is null) break;
            id = style.BasedOn?.Val?.Value;
        }
        return int.TryParse(styles?.DocDefaults?.ParagraphPropertiesDefault?.ParagraphPropertiesBaseStyle?.SpacingBetweenLines?.After?.Value, out var fallback) ? fallback : null;
    }

    public static Size? Measure(WordprocessingDocument doc)
    {
        var body = doc.MainDocumentPart?.Document?.Body;
        if (body is null) return null;
        var styles = doc.MainDocumentPart!.StyleDefinitionsPart?.Styles;
        var byId = styles?.Elements<Style>().Where(s => s.StyleId?.Value is not null).GroupBy(s => s.StyleId!.Value!).ToDictionary(g => g.Key, g => g.First(), StringComparer.Ordinal)
            ?? new Dictionary<string, Style>(StringComparer.Ordinal);
        var normal = styles?.Elements<Style>().FirstOrDefault(s => s.Type?.Value == StyleValues.Paragraph && s.Default?.Value == true);
        var defaults = styles?.DocDefaults;

        var section = body.Descendants<SectionProperties>().LastOrDefault();
        var size = section?.GetFirstChild<PageSize>();
        var margin = section?.GetFirstChild<PageMargin>();
        double pageWidth = (size?.Width?.Value ?? 12240u) / 20.0, pageHeight = (size?.Height?.Value ?? 15840u) / 20.0;
        double left = (margin?.Left?.Value ?? 1440u) / 20.0, right = (margin?.Right?.Value ?? 1440u) / 20.0;
        double top = Math.Abs(margin?.Top?.Value ?? 1440) / 20.0, bottom = Math.Abs(margin?.Bottom?.Value ?? 1440) / 20.0;
        var textWidth = pageWidth - left - right;
        var textHeight = pageHeight - top - bottom;
        if (textWidth < 72 || textHeight < 72) return null;

        IEnumerable<Style> Chain(string? id)
        {
            for (var depth = 0; id is not null && depth < 10 && byId.TryGetValue(id, out var style); depth++)
            {
                yield return style;
                id = style.BasedOn?.Val?.Value;
            }
            if (normal is not null) yield return normal;
        }
        static double? Number(string? value) => double.TryParse(value, System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out var n) ? n : null;

        var defaultSize = Number(defaults?.RunPropertiesDefault?.RunPropertiesBaseStyle?.FontSize?.Val?.Value) / 2 ?? 10;
        var defaultSpacing = defaults?.ParagraphPropertiesDefault?.ParagraphPropertiesBaseStyle?.SpacingBetweenLines;
        // Letter widths: Calibri's for text in Calibri (or in the theme's font, which is Calibri unless changed), Arial's otherwise.
        var arial = FontMeasure.For("Arial");
        var calibri = FontMeasure.For("Calibri");
        var defaultFonts = defaults?.RunPropertiesDefault?.RunPropertiesBaseStyle?.RunFonts;
        FontMeasure For(RunFonts? fonts, FontMeasure fallback)
        {
            if (fonts?.Ascii?.Value is { } name) return name.Contains("Calibri", StringComparison.OrdinalIgnoreCase) || name.Contains("Carlito", StringComparison.OrdinalIgnoreCase) ? calibri : arial;
            return fonts?.AsciiTheme is not null ? calibri : fallback;
        }
        var defaultMeasure = For(defaultFonts, arial);

        double total = 0;
        var lineHeights = new List<double>();
        foreach (var paragraph in body.Descendants<Paragraph>())
        {
            var own = paragraph.ParagraphProperties;
            var chain = Chain(own?.ParagraphStyleId?.Val?.Value).ToList();
            var styleSize = chain.Select(s => Number(s.StyleRunProperties?.FontSize?.Val?.Value)).FirstOrDefault(v => v is not null) / 2 ?? defaultSize;
            T? First<T>(Func<SpacingBetweenLines, T?> pick) where T : class =>
                (own?.SpacingBetweenLines is { } direct ? pick(direct) : null)
                ?? chain.Select(s => s.StyleParagraphProperties?.SpacingBetweenLines is { } sp ? pick(sp) : null).FirstOrDefault(v => v is not null)
                ?? (defaultSpacing is not null ? pick(defaultSpacing) : null);
            var styleMeasure = chain.Select(s => s.StyleRunProperties?.RunFonts).Where(f => f is not null).Select(f => For(f, defaultMeasure)).FirstOrDefault() ?? defaultMeasure;
            var indentation = own?.Indentation ?? chain.Select(s => s.StyleParagraphProperties?.Indentation).FirstOrDefault(i => i is not null);
            var indent = ((Number(indentation?.Left?.Value ?? indentation?.Start?.Value) ?? 0) + (Number(indentation?.Right?.Value ?? indentation?.End?.Value) ?? 0)) / 20;

            // Words are laid on lines the way Word does it: a word that does not fit starts the next line.
            var hanging = (Number(indentation?.Hanging?.Value) ?? 0) / 20;
            var firstLine = (Number(indentation?.FirstLine?.Value) ?? 0) / 20;
            var available = Math.Max(textWidth - indent, 72);
            double largest = 0, used = 0, word = 0, pendingSpace = 0, factor = 0;
            var lines = 1;
            var room = Math.Max(available + hanging - firstLine, 72);
            var any = false;
            void EndWord()
            {
                if (word <= 0) return;
                if (used > 0 && used + pendingSpace + word > room) { lines++; used = word; room = available; }
                else used += (used > 0 ? pendingSpace : 0) + word;
                word = 0;
                pendingSpace = 0;
            }
            foreach (var run in paragraph.Descendants<Run>())
            {
                var runSize = Number(run.RunProperties?.FontSize?.Val?.Value) / 2 ?? styleSize;
                var bold = run.RunProperties?.Bold is { } b && (b.Val is null || b.Val.Value);
                var font = For(run.RunProperties?.RunFonts, styleMeasure);
                foreach (var child in run.ChildElements)
                {
                    if (child is TabChar) { EndWord(); pendingSpace += runSize * 2; continue; }
                    if (child is Break) { EndWord(); lines++; used = 0; room = available; continue; }
                    if (child is not Text text) continue;
                    foreach (var ch in text.Text)
                    {
                        if (char.IsWhiteSpace(ch)) { EndWord(); pendingSpace += font.Unit(" ", bold) * runSize; continue; }
                        word += font.Unit(ch.ToString(), bold) * runSize;
                        any = true;
                        if (runSize > largest) { largest = runSize; factor = ReferenceEquals(font, calibri) ? 1.2207 : 1.149; }
                        // After a hyphen a word may continue on the next line.
                        if (ch == '-') EndWord();
                    }
                }
            }
            EndWord();
            if (largest == 0) { largest = styleSize; factor = ReferenceEquals(styleMeasure, calibri) ? 1.2207 : 1.149; }
            var width = any ? 1 : 0;
            var natural = largest * factor; // the height of a single-spaced line in that font
            var line = Number(First(s => s.Line?.Value));
            var rule = First(s => s.LineRule?.InnerText);
            var height = line is null ? natural
                : rule == "exact" ? line.Value / 20
                : rule == "atLeast" ? Math.Max(line.Value / 20, natural)
                : natural * line.Value / 240;
            if (width > 0) lineHeights.Add(height);
            total += lines * height + ((Number(First(s => s.Before?.Value)) ?? 0) + (Number(First(s => s.After?.Value)) ?? 0)) / 20;
        }
        lineHeights.Sort();
        return new Size(total, textHeight, lineHeights.Count == 0 ? defaultSize * 1.17 : lineHeights[lineHeights.Count / 2]);
    }
}
