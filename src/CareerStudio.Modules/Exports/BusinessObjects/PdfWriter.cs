using System.Reflection;
using CareerStudio.Modules.Templates.BusinessObjects;
using UglyToad.PdfPig.Core;
using UglyToad.PdfPig.Writer;
using PdfPageSize = UglyToad.PdfPig.Content.PageSize;

namespace CareerStudio.Modules.Exports.BusinessObjects;

/// <summary>
/// Writes a resume as a PDF with real, selectable text in one column, emitted in reading order, so the text a
/// program extracts from it is the resume from top to bottom. Fonts are embedded: Liberation Sans stands in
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

    public static byte[] Write(IReadOnlyList<Block> blocks, ResumeDesign design, string title)
    {
        var builder = new PdfDocumentBuilder { ArchiveStandard = PdfAStandard.None };
        builder.DocumentInformation.Title = title;
        builder.DocumentInformation.Producer = "Career Studio";
        var files = Fonts.Value.TryGetValue(design.FontFamily, out var found) ? found : Fonts.Value["Arial"];
        var writer = new Writer(builder, design, builder.AddTrueTypeFont(files.Regular), builder.AddTrueTypeFont(files.Bold));
        for (var i = 0; i < blocks.Count; i++) writer.Add(blocks[i], i + 1 < blocks.Count ? blocks[i + 1] : null);
        return builder.Build();
    }

    private static byte[] Load(string name)
    {
        var assembly = Assembly.GetExecutingAssembly();
        var resource = assembly.GetManifestResourceNames().Single(n => n.EndsWith("." + name, StringComparison.Ordinal));
        using var stream = assembly.GetManifestResourceStream(resource)!;
        using var copy = new MemoryStream();
        stream.CopyTo(copy);
        return copy.ToArray();
    }

    /// <summary>A piece of text in one font; a line is a list of these.</summary>
    private readonly record struct Piece(string Text, bool Bold, double Width);

    private sealed class Writer
    {
        private const double BulletIndent = 12;
        private const double Gap = 12;

        private readonly PdfDocumentBuilder _builder;
        private readonly ResumeDesign _d;
        private readonly PdfDocumentBuilder.AddedFont _regular, _bold;
        private readonly PdfPageSize _size;
        private readonly double _margin, _pageWidth, _pageHeight;
        private readonly (byte R, byte G, byte B) _accent;
        private readonly Dictionary<(char, bool), bool> _supported = [];
        private PdfPageBuilder _page;
        private double _y; // the top of the next line, measured up from the bottom of the page

        public Writer(PdfDocumentBuilder builder, ResumeDesign design, PdfDocumentBuilder.AddedFont regular, PdfDocumentBuilder.AddedFont bold)
        {
            _builder = builder;
            _d = design;
            _regular = regular;
            _bold = bold;
            _size = design.PaperSize == DesignRules.PaperA4 ? PdfPageSize.A4 : PdfPageSize.Letter;
            _margin = design.MarginsIn * 72;
            _page = builder.AddPage(_size);
            _pageWidth = (double)_page.PageSize.Width;
            _pageHeight = (double)_page.PageSize.Height;
            _y = _pageHeight - _margin;
            var hex = design.AccentColor.TrimStart('#');
            _accent = hex.Length == 6 && int.TryParse(hex, System.Globalization.NumberStyles.HexNumber, null, out var rgb)
                ? ((byte)(rgb >> 16), (byte)(rgb >> 8), (byte)rgb) : ((byte)0, (byte)0, (byte)0);
        }

        private double TextWidth => _pageWidth - 2 * _margin;
        private double LineHeight(double size) => size * 1.2 * _d.LineSpacing;

        public void Add(Block block, Block? next)
        {
            var body = _d.BodyPt;
            switch (block.Kind)
            {
                case BlockKind.Name:
                    Lines(block.Text, bold: true, size: _d.HeadingPt + 6, after: 2);
                    break;
                case BlockKind.Contact:
                    Lines(block.Text, bold: false, size: body, after: _d.ParagraphSpacingPt);
                    break;
                case BlockKind.SectionHeading:
                {
                    var size = _d.HeadingPt;
                    // Keep the heading with what follows: never leave it alone at the foot of a page.
                    _y -= body;
                    Reserve(LineHeight(size) + 4 + 2 * LineHeight(body));
                    Lines(block.Text.ToUpperInvariant(), bold: true, size: size, after: 0, color: _accent);
                    _page.SetStrokeColor(_accent.R, _accent.G, _accent.B);
                    _page.DrawLine(new PdfPoint(_margin, _y - 1), new PdfPoint(_pageWidth - _margin, _y - 1), 0.75);
                    _page.ResetColor();
                    _y -= 5;
                    break;
                }
                case BlockKind.EntryHeading:
                    _y -= 4;
                    Reserve(LineHeight(body) * (next?.Kind is BlockKind.Detail ? 3 : 2));
                    Lines(block.Text, bold: true, size: body, after: 1, right: block.Right);
                    break;
                case BlockKind.Detail:
                    Lines(block.Text, bold: false, size: body, after: 1);
                    break;
                case BlockKind.Paragraph:
                    Lines(block.Text, bold: false, size: body, after: _d.ParagraphSpacingPt, lead: block.Lead);
                    break;
                case BlockKind.Bullet:
                    Lines(block.Text, bold: false, size: body, after: Math.Min(_d.ParagraphSpacingPt, 2), indent: BulletIndent, marker: "•");
                    break;
            }
        }

        /// <summary>Starts a new page unless this much height is still free on the current one.</summary>
        private void Reserve(double height)
        {
            if (_y - height >= _margin) return;
            _page = _builder.AddPage(_size);
            _y = _pageHeight - _margin;
        }

        private void Lines(string text, bool bold, double size, double after, string? right = null, string? lead = null,
            double indent = 0, string? marker = null, (byte R, byte G, byte B)? color = null)
        {
            var rightPiece = right is null ? (Piece?)null : Measure(right, false, size);
            var width = TextWidth - indent;
            var words = new List<Piece>();
            if (lead is not null) words.AddRange(Words(lead, true, size));
            words.AddRange(Words(text, bold, size));
            var space = Measure(" ", false, size).Width;

            var lines = new List<List<Piece>>();
            var current = new List<Piece>();
            double used = 0;
            foreach (var word in words)
            {
                // Only the first line shares its width with the right-hand text.
                var limit = lines.Count == 0 && rightPiece is { } r ? width - r.Width - Gap : width;
                var needed = current.Count == 0 ? word.Width : used + space + word.Width;
                if (current.Count > 0 && needed > limit)
                {
                    lines.Add(current);
                    current = [];
                    needed = word.Width;
                }
                current.Add(word);
                used = needed;
            }
            if (current.Count > 0 || lines.Count == 0) lines.Add(current);

            var height = LineHeight(size);
            for (var i = 0; i < lines.Count; i++)
            {
                Reserve(height);
                var baseline = _y - size; // roughly the ascent
                if (color is { } c) _page.SetTextAndFillColor(c.R, c.G, c.B);
                if (i == 0 && marker is not null) Draw(Measure(marker, false, size), _margin + 2, baseline, size);
                // Each run of words in one font is written as a single string with real spaces in it, so a program
                // that reads the text without looking at positions still gets separate words.
                var x = _margin + indent;
                var hasRight = i == 0 && rightPiece is not null;
                for (var start = 0; start < lines[i].Count;)
                {
                    var end = start;
                    while (end < lines[i].Count && lines[i][end].Bold == lines[i][start].Bold) end++;
                    var last = end == lines[i].Count;
                    var run = string.Join(' ', lines[i].Skip(start).Take(end - start).Select(w => w.Text)) + (last && !hasRight && i == lines.Count - 1 ? "" : " ");
                    var piece = Measure(run, lines[i][start].Bold, size);
                    Draw(piece, x, baseline, size);
                    x += piece.Width;
                    start = end;
                }
                if (i == 0 && rightPiece is { } rp) Draw(rp, _pageWidth - _margin - rp.Width, baseline, size);
                if (color is not null) _page.ResetColor();
                _y -= height;
            }
            _y -= after;
        }

        private void Draw(Piece piece, double x, double baseline, double size)
        {
            if (piece.Text.Length > 0) _page.AddText(piece.Text, size, new PdfPoint(x, baseline), piece.Bold ? _bold : _regular);
        }

        /// <summary>Splits text into measured words; a word wider than the page is cut into pieces that fit.</summary>
        private IEnumerable<Piece> Words(string text, bool bold, double size)
        {
            foreach (var word in text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries))
            {
                var piece = Measure(word, bold, size);
                if (piece.Width <= TextWidth - BulletIndent) { yield return piece; continue; }
                var start = 0;
                for (var end = 1; end <= piece.Text.Length; end++)
                {
                    if (end < piece.Text.Length && Measure(piece.Text[start..(end + 1)], bold, size).Width <= TextWidth - BulletIndent) continue;
                    yield return Measure(piece.Text[start..end], bold, size);
                    start = end;
                }
            }
        }

        private Piece Measure(string text, bool bold, double size)
        {
            var font = bold ? _bold : _regular;
            var clean = string.Create(text.Length, (text, bold, this), static (span, s) =>
            {
                for (var i = 0; i < span.Length; i++) span[i] = s.Item3.Supported(s.text[i], s.bold) ? s.text[i] : '?';
            });
            if (clean.Length == 0) return new Piece("", bold, 0);
            var letters = _page.MeasureText(clean, size, new PdfPoint(0, 0), font);
            return new Piece(clean, bold, letters.Count == 0 ? 0 : (double)letters[^1].EndBaseLine.X);
        }

        /// <summary>Whether the embedded font can draw this character; anything else is written as "?".</summary>
        private bool Supported(char ch, bool bold)
        {
            if (_supported.TryGetValue((ch, bold), out var known)) return known;
            bool ok;
            try
            {
                ok = !char.IsControl(ch) && !char.IsSurrogate(ch)
                    && _page.MeasureText(ch.ToString(), 10, new PdfPoint(0, 0), bold ? _bold : _regular).Count == 1;
            }
            catch (Exception e) when (e is InvalidOperationException or ArgumentException or KeyNotFoundException)
            {
                ok = false;
            }
            return _supported[(ch, bold)] = ok;
        }
    }
}
