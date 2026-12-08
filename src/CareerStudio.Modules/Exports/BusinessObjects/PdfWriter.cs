using System.Reflection;
using CareerStudio.Modules.Templates.BusinessObjects;
using UglyToad.PdfPig.Core;
using UglyToad.PdfPig.Writer;
using PdfPageSize = UglyToad.PdfPig.Content.PageSize;

namespace CareerStudio.Modules.Exports.BusinessObjects;

/// <summary>
/// Writes a resume as a PDF with real, selectable text in one column, emitted in reading order, so the text a
/// program extracts from it is the resume from top to bottom. The lines and pages are those <see cref="PageFit"/> worked out. Fonts are embedded: Liberation Sans stands in
/// for Arial and Carlito for Calibri (same letter widths, open licences), so the file looks the same anywhere.
/// The PDF is not tagged for screen readers; the Word file is the accessible one.
/// </summary>
public static class PdfWriter
{
    public const string ContentType = "application/pdf";

    private static readonly Lazy<Dictionary<string, (byte[] Regular, byte[] Bold)>> Fonts = new(() => new(StringComparer.OrdinalIgnoreCase)
    {
        ["Arial"] = (Load("LiberationSans-Regular.ttf"), Load("LiberationSans-Bold.ttf")),
        ["Calibri"] = (Load("Carlito-Regular.ttf"), Load("Carlito-Bold.ttf")),
    });

    public static byte[] Write(IReadOnlyList<Block> blocks, ResumeDesign design, string title, int? pages = null) =>
        Write(PageFit.Fit(blocks, design, pages), design, title);

    public static byte[] Write(Fitted fit, ResumeDesign design, string title)
    {
        var builder = new PdfDocumentBuilder { ArchiveStandard = PdfAStandard.None };
        builder.DocumentInformation.Title = title;
        builder.DocumentInformation.Producer = "Career Studio";
        var files = FontFiles(design.FontFamily);
        var regular = builder.AddTrueTypeFont(files.Regular);
        var bold = builder.AddTrueTypeFont(files.Bold);
        var size = design.PaperSize == DesignRules.PaperA4 ? PdfPageSize.A4 : PdfPageSize.Letter;
        var pages = Enumerable.Range(0, fit.Pages).Select(_ => builder.AddPage(size)).ToList();
        var hex = design.AccentColor.TrimStart('#');
        var accent = hex.Length == 6 && int.TryParse(hex, System.Globalization.NumberStyles.HexNumber, null, out var rgb)
            ? ((byte)(rgb >> 16), (byte)(rgb >> 8), (byte)rgb) : ((byte)0, (byte)0, (byte)0);
        var margin = fit.Spec.MarginPt;

        foreach (var block in fit.Blocks)
        {
            var kind = block.Block.Kind;
            var indent = kind == BlockKind.Bullet ? PageFit.BulletIndent : 0;
            for (var r = 0; r < block.Rows.Count; r++)
            {
                var row = block.Rows[r];
                var page = pages[row.Page];
                var height = (double)page.PageSize.Height;
                // The text sits in the middle of its line: the same place Word puts it.
                var baseline = height - margin - row.Top - (block.LineHeight - block.Size * 1.15) / 2 - block.Size * 0.905;
                var last = r == block.Rows.Count - 1;
                if (kind == BlockKind.SectionHeading) page.SetTextAndFillColor(accent.Item1, accent.Item2, accent.Item3);
                if (r == 0 && kind == BlockKind.Bullet) page.AddText("•", block.Size, new PdfPoint(margin + PageFit.BulletMarkAt, baseline), regular);
                // Each run of words in one font is written as a single string with real spaces in it, so a program
                // that reads the text without looking at positions still gets separate words.
                var x = margin + indent;
                // Every line of running text except a paragraph's last is spread to the right margin, word by word.
                // Each word is written with the space after it, so the text read out of the file is unchanged.
                if (PageFit.Justified(kind) && !last && row.Right is null)
                {
                    var words = row.Pieces.SelectMany(p => p.Text.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(w => (Text: w + " ", p.Bold))).ToList();
                    var widths = words.Select(w => Width(page, w.Text.TrimEnd(), block.Size, w.Bold ? bold : regular)).ToList();
                    var space = Width(page, "a a", block.Size, regular) - Width(page, "aa", block.Size, regular);
                    var spare = fit.TextWidth - indent - widths.Sum() - space * (words.Count - 1);
                    var each = words.Count > 1 ? spare / (words.Count - 1) : 0;
                    if (each >= 0 && each <= block.Size * 0.6)
                    {
                        for (var w = 0; w < words.Count; w++)
                        {
                            page.AddText(words[w].Text, block.Size, new PdfPoint(x, baseline), words[w].Bold ? bold : regular);
                            x += widths[w] + space + each;
                        }
                        continue;
                    }
                }
                for (var i = 0; i < row.Pieces.Count; i++)
                {
                    var piece = row.Pieces[i];
                    var end = i == row.Pieces.Count - 1;
                    // A piece already ends with the space that follows it; only the end of a line needs one added.
                    var text = piece.Text + (end && !(last && row.Right is null) ? " " : "");
                    if (text.Length > 0) page.AddText(text, block.Size, new PdfPoint(x, baseline), piece.Bold ? bold : regular);
                    x += piece.Width;
                }
                if (row.Right is { } right && right.Text.Length > 0)
                    page.AddText(right.Text + (last ? "" : " "), block.Size, new PdfPoint(fit.PageWidth - margin - right.Width, baseline), regular);
                if (kind == BlockKind.SectionHeading)
                {
                    page.ResetColor();
                    if (last)
                    {
                        var y = height - margin - row.Top - block.LineHeight - 1;
                        page.SetStrokeColor(accent.Item1, accent.Item2, accent.Item3);
                        page.DrawLine(new PdfPoint(margin, y), new PdfPoint(fit.PageWidth - margin, y), 0.75);
                        page.ResetColor();
                    }
                }
            }
        }
        return builder.Build();
    }

    private static double Width(PdfPageBuilder page, string text, double size, PdfDocumentBuilder.AddedFont font)
    {
        if (text.Length == 0) return 0;
        var letters = page.MeasureText(text, size, new PdfPoint(0, 0), font);
        return letters.Count == 0 ? 0 : (double)(letters[^1].EndBaseLine.X - letters[0].StartBaseLine.X);
    }

    internal static (byte[] Regular, byte[] Bold) FontFiles(string family) =>
        Fonts.Value.TryGetValue(family, out var found) ? found : Fonts.Value["Arial"];

    private static byte[] Load(string name)
    {
        var assembly = Assembly.GetExecutingAssembly();
        var resource = assembly.GetManifestResourceNames().Single(n => n.EndsWith("." + name, StringComparison.Ordinal));
        using var stream = assembly.GetManifestResourceStream(resource)!;
        using var copy = new MemoryStream();
        stream.CopyTo(copy);
        return copy.ToArray();
    }
}
