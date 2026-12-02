using System.Text;
using CareerStudio.Modules.Templates.BusinessObjects;
using UglyToad.PdfPig.Core;
using UglyToad.PdfPig.Writer;
using PdfPageSize = UglyToad.PdfPig.Content.PageSize;

namespace CareerStudio.Modules.Exports.BusinessObjects;

/// <summary>
/// The sizes a resume file is written with. They start from the resume's design and are adjusted by
/// <see cref="PageFit"/> so the text ends at the foot of a page. Everything is in points.
/// </summary>
/// <param name="Line">Line height as a multiple of the font size.</param>
/// <param name="Gap">How much the space between paragraphs, entries and sections is stretched (1 = as designed).</param>
public sealed record FitSpec(double BodyPt, double HeadingPt, double MarginIn, double Line, double Gap, double ParagraphPt)
{
    public double NamePt => HeadingPt + 6;
    public double MarginPt => MarginIn * 72;

    public double Size(BlockKind kind) => kind switch
    {
        BlockKind.Name => NamePt,
        BlockKind.SectionHeading => HeadingPt,
        _ => BodyPt,
    };

    /// <summary>The exact height of one line of this kind, in whole twentieths of a point (the unit Word stores).</summary>
    public double LineHeight(BlockKind kind) => PageFit.Twip(Size(kind) * Line);

    /// <summary>The space above a block, which depends on what comes before it.</summary>
    public double Before(BlockKind kind, BlockKind? previous)
    {
        if (previous is null) return 0;
        var paragraph = Math.Max(ParagraphPt, 1.5);
        var value = kind switch
        {
            BlockKind.Name => 0,
            BlockKind.Contact => 2,
            BlockKind.SectionHeading => Gap * (BodyPt * 0.9 + 2),
            _ when previous == BlockKind.SectionHeading => PageFit.AfterRule,
            BlockKind.EntryHeading => Gap * (paragraph + 4),
            BlockKind.Detail => 1,
            BlockKind.Bullet => previous == BlockKind.Bullet ? Gap * Math.Clamp(ParagraphPt, 1, 3) : 2,
            _ => previous is BlockKind.EntryHeading or BlockKind.Detail ? 2 : Gap * paragraph,
        };
        return PageFit.Twip(value);
    }
}

/// <summary>One piece of a line in one font.</summary>
public readonly record struct FitPiece(string Text, bool Bold, double Width);

/// <param name="Top">Distance from the top of the page's text area to the top of this line.</param>
/// <param name="Right">Text set against the right margin on this line (dates).</param>
public sealed record FitRow(IReadOnlyList<FitPiece> Pieces, FitPiece? Right, int Page, double Top);

public sealed record FitBlock(Block Block, double Before, double LineHeight, double Size, IReadOnlyList<FitRow> Rows)
{
    /// <summary>True when the dates did not fit beside the heading and sit on a line of their own.</summary>
    public bool RightOnOwnRow => Rows.Count > 0 && Rows[^1].Right is not null && Rows[^1].Pieces.Count == 0;
}

/// <param name="Remaining">The height left unused at the foot of the last page.</param>
public sealed record Fitted(FitSpec Spec, IReadOnlyList<FitBlock> Blocks, int Pages, double Remaining, double PageWidth, double PageHeight)
{
    public double TextWidth => PageWidth - 2 * Spec.MarginPt;
    public double TextHeight => PageHeight - 2 * Spec.MarginPt;
}

/// <summary>
/// Lays a resume out so that it fills whole pages: the last page ends at the bottom margin instead of part-way
/// down. It measures the text with the real letter widths, then looks for the sizes closest to the resume's
/// design (text size, margins, line height, and the space between sections and entries) at which the text ends
/// at the foot of a page. Both writers draw the result, so the Word and PDF files break lines and pages alike.
/// A resume too short to fill one page even at the largest sizes allowed is made as full as those sizes allow.
/// </summary>
public static class PageFit
{
    public const double BulletIndent = 18, BulletMarkAt = 7.2;
    /// <summary>The space between the line under a section heading and the first line of the section.</summary>
    public const double AfterRule = 4;
    /// <summary>The height Word gives the line under a section heading (its gap from the text plus its thickness).</summary>
    public const double RuleHeight = 1.75;
    public const int MaxPages = 3;

    private const double MinTabGap = 12;
    // Word is given a hair less room than there is, so a tiny difference in its own measuring cannot push a
    // word to the next line, or a line to the next page.
    private const double WidthSafety = 0.2, HeightSafety = 1.5;
    /// <summary>
    /// A word that fits, or fails to fit, by less than this is a close call that Word might decide the other
    /// way. Sizes at which no line is a close call are preferred, so Word's lines are the ones expected here.
    /// </summary>
    private const double CloseCall = 0.6;

    private static readonly double[] BodySizes = [9, 9.5, 10, 10.5, 11, 11.5, 12];
    private static readonly double[] Margins = [0.5, 0.6, 0.7, 0.75, 0.8, 0.9, 1.0];
    private static readonly double[] LineSpacings = [1.0, 1.05, 1.1, 1.15, 1.2, 1.25, 1.3];
    private const double GapMin = 0.6, GapMax = 3.0;
    /// <summary>Line height of single-spaced text, as a multiple of its size.</summary>
    private const double SingleLine = 1.15;

    private const string TypicalText = "Rebuilt the payments ledger in C# and ASP.NET Core, cutting end-of-day processing time by 30% and removing a nightly manual step.";

    /// <summary>
    /// About how many characters of ordinary text fit on two lines of a bullet point <paramref name="width"/> points
    /// wide at this font and size, with a little held back because lines rarely fill to the last letter.
    /// </summary>
    public static int TwoLineChars(string fontFamily, double size, double width)
    {
        var perCharacter = FontMeasure.For(fontFamily).Unit(TypicalText, false) / TypicalText.Length * size;
        return Math.Max(80, (int)Math.Floor(2 * width / perCharacter * 0.94));
    }

    /// <summary>The same for the standard layout of a design.</summary>
    public static int TwoLineChars(ResumeDesign design)
    {
        var pageWidth = design.PaperSize == DesignRules.PaperA4 ? 595.3 : 612.0;
        return TwoLineChars(design.FontFamily, design.BodyPt, pageWidth - 2 * design.MarginsIn * 72 - BulletIndent);
    }

    /// <summary>Whether a block is running text, set flush with both margins: paragraphs and bullet points, not headings.</summary>
    public static bool Justified(BlockKind kind) => kind is BlockKind.Paragraph or BlockKind.Bullet;

    public static double Twip(double points) => Math.Round(points * 20, MidpointRounding.AwayFromZero) / 20;

    /// <param name="wanted">The number of pages wanted, when the person chose one; settings that give that many pages are then preferred.</param>
    public static Fitted Fit(IReadOnlyList<Block> blocks, ResumeDesign design, int? wanted = null)
    {
        var size = design.PaperSize == DesignRules.PaperA4 ? PdfPageSize.A4 : PdfPageSize.Letter;
        var (pageWidth, pageHeight) = size == PdfPageSize.A4 ? (595.3, 841.9) : (612.0, 792.0);
        var measure = FontMeasure.For(design.FontFamily);
        var source = blocks.Select(b => new Source(b, measure)).ToList();
        var headingStep = Math.Clamp(design.HeadingPt - design.BodyPt, 1, 3);

        Candidate? best = null;
        foreach (var body in BodySizes)
        foreach (var margin in Margins)
        {
            var draft = new FitSpec(body, body + headingStep, margin, SingleLine, 1, design.ParagraphSpacingPt);
            var textWidth = pageWidth - 2 * draft.MarginPt;
            var textHeight = pageHeight - 2 * draft.MarginPt - HeightSafety;
            var closeCalls = 0;
            var wrapped = source.Select(s => s.Wrap(draft, textWidth, measure, ref closeCalls)).ToList();

            foreach (var spacing in LineSpacings)
            {
                var spec = draft with { Line = SingleLine * spacing };
                var tight = Paginate(source, wrapped, spec with { Gap = GapMin }, textHeight);
                var loose = Paginate(source, wrapped, spec with { Gap = GapMax }, textHeight);
                for (var pages = tight.Pages; pages <= Math.Max(tight.Pages, Math.Min(loose.Pages, MaxPages)); pages++)
                {
                    // The largest stretch at which the text still ends on this page.
                    double low = GapMin, high = GapMax;
                    var found = tight;
                    var foundGap = GapMin;
                    if (loose.Pages <= pages) (found, foundGap) = (loose, GapMax);
                    else
                        for (var step = 0; step < 14; step++)
                        {
                            var middle = (low + high) / 2;
                            var tried = Paginate(source, wrapped, spec with { Gap = middle }, textHeight);
                            if (tried.Pages <= pages)
                            {
                                low = middle;
                                if (tried.Pages == pages && (found.Pages != pages || tried.Remaining <= found.Remaining)) (found, foundGap) = (tried, middle);
                            }
                            else high = middle;
                        }
                    if (found.Pages != pages) continue;
                    var candidate = new Candidate(spec with { Gap = foundGap }, wrapped, found.Pages, found.Remaining, closeCalls, Distance(spec with { Gap = foundGap }, design, spacing));
                    if (best is null || Better(candidate, best, textHeight, wanted)) best = candidate;
                }
            }
        }

        var chosen = best!;
        var final = Paginate(source, chosen.Wrapped, chosen.Spec, pageHeight - 2 * chosen.Spec.MarginPt - HeightSafety, keep: true);
        return new Fitted(chosen.Spec, final.Blocks!, final.Pages, final.Remaining + HeightSafety, pageWidth, pageHeight);
    }

    /// <summary>
    /// How many more lines of text it would take to fill the last page at the design's own sizes and spacing:
    /// the room there is for more content before anything has to be stretched.
    /// </summary>
    public static int MissingLines(IReadOnlyList<Block> blocks, ResumeDesign design) => Measure(blocks, design).Missing;

    /// <param name="Lines">Lines of text at the design's own sizes.</param>
    /// <param name="Pages">Pages those lines take at the design's own sizes.</param>
    /// <param name="Missing">More lines the last page could hold.</param>
    public sealed record Size(int Lines, int Pages, int Missing);

    /// <summary>How long a resume is at its design's own sizes, before anything is adjusted to fill the page.</summary>
    public static Size Measure(IReadOnlyList<Block> blocks, ResumeDesign design)
    {
        if (blocks.Count == 0) return new Size(0, 1, 0);
        var pageHeight = design.PaperSize == DesignRules.PaperA4 ? 841.9 : 792.0;
        var pageWidth = design.PaperSize == DesignRules.PaperA4 ? 595.3 : 612.0;
        var measure = FontMeasure.For(design.FontFamily);
        var source = blocks.Select(b => new Source(b, measure)).ToList();
        var spec = new FitSpec(design.BodyPt, design.BodyPt + Math.Clamp(design.HeadingPt - design.BodyPt, 1, 3), design.MarginsIn,
            SingleLine * design.LineSpacing, 1, design.ParagraphSpacingPt);
        var closeCalls = 0;
        var wrapped = source.Select(s => s.Wrap(spec, pageWidth - 2 * spec.MarginPt, measure, ref closeCalls)).ToList();
        var paged = Paginate(source, wrapped, spec, pageHeight - 2 * spec.MarginPt - HeightSafety);
        var missing = (int)Math.Floor(paged.Remaining / (spec.LineHeight(BlockKind.Bullet) + spec.Before(BlockKind.Bullet, BlockKind.Bullet)));
        return new Size(wrapped.Sum(w => w.Count), paged.Pages, missing);
    }

    private sealed record Candidate(FitSpec Spec, List<List<FitRow>> Wrapped, int Pages, double Remaining, int CloseCalls, double Distance);

    /// <summary>Full pages first (within the page limit when that is possible), then whatever stays closest to the design.</summary>
    private static bool Better(Candidate a, Candidate b, double textHeight, int? wanted)
    {
        // The page count the person asked for comes first; when the text cannot be made to fit it, the nearest count does.
        if (wanted is { } w && a.Pages != b.Pages) return Math.Abs(a.Pages - w) < Math.Abs(b.Pages - w) || (Math.Abs(a.Pages - w) == Math.Abs(b.Pages - w) && a.Pages < b.Pages);
        var aOver = a.Pages > MaxPages;
        var bOver = b.Pages > MaxPages;
        if (aOver != bOver) return bOver;
        if (aOver && a.Pages != b.Pages) return a.Pages < b.Pages;
        var full = a.Spec.BodyPt * a.Spec.Line; // within one line of the bottom margin counts as full
        var aFull = a.Remaining <= full;
        var bFull = b.Remaining <= b.Spec.BodyPt * b.Spec.Line;
        if (aFull != bFull) return aFull;
        if (!aFull)
        {
            var difference = a.Remaining / textHeight - b.Remaining / textHeight;
            if (Math.Abs(difference) > 0.01) return difference < 0;
        }
        if (a.CloseCalls != b.CloseCalls) return a.CloseCalls < b.CloseCalls;
        return a.Distance < b.Distance;
    }

    /// <summary>How far a set of sizes is from the resume's own design; smaller is closer.</summary>
    private static double Distance(FitSpec spec, ResumeDesign design, double spacing) =>
        Math.Abs(spec.BodyPt - design.BodyPt) / 0.5
        + Math.Abs(spec.MarginIn - design.MarginsIn) / 0.1 * 0.7
        + Math.Abs(spacing - design.LineSpacing) / 0.05 * 0.6
        + Math.Abs(Math.Log2(spec.Gap)) * 3;

    private sealed record Paged(int Pages, double Remaining, List<FitBlock>? Blocks);

    private static bool KeepsWithNext(BlockKind kind) => kind is BlockKind.SectionHeading or BlockKind.EntryHeading or BlockKind.Detail;

    /// <summary>
    /// Places the wrapped lines on pages the way Word does: a heading stays on the page of the line that follows
    /// it, a heading's own lines are not split, and the space above a paragraph is dropped at the top of a page.
    /// </summary>
    private static Paged Paginate(List<Source> source, List<List<FitRow>> wrapped, FitSpec spec, double textHeight, bool keep = false)
    {
        var result = keep ? new List<FitBlock>(source.Count) : null;
        var page = 0;
        double y = 0;
        BlockKind? previous = null;

        double Height(int i) => wrapped[i].Count * spec.LineHeight(source[i].Block.Kind) + (source[i].Block.Kind == BlockKind.SectionHeading ? RuleHeight : 0);
        void NewPage() { page++; y = 0; }

        for (var i = 0; i < source.Count; i++)
        {
            var kind = source[i].Block.Kind;
            var before = spec.Before(kind, previous);
            var line = spec.LineHeight(kind);
            var chained = i > 0 && KeepsWithNext(source[i - 1].Block.Kind);

            if (!chained && KeepsWithNext(kind) && y > 0)
            {
                var need = before + Height(i);
                var j = i + 1;
                for (; j < source.Count && KeepsWithNext(source[j].Block.Kind); j++)
                    need += spec.Before(source[j].Block.Kind, source[j - 1].Block.Kind) + Height(j);
                if (j < source.Count) need += spec.Before(source[j].Block.Kind, source[j - 1].Block.Kind) + spec.LineHeight(source[j].Block.Kind);
                if (y + need > textHeight) NewPage();
            }
            if (KeepsWithNext(kind) && y > 0 && y + before + Height(i) > textHeight) NewPage();

            var rows = keep ? new List<FitRow>(wrapped[i].Count) : null;
            var used = y == 0 ? 0 : before;
            for (var r = 0; r < wrapped[i].Count; r++)
            {
                var gap = r == 0 ? (y == 0 ? 0 : before) : 0;
                if (y > 0 && y + gap + line > textHeight)
                {
                    NewPage();
                    gap = 0;
                    if (r == 0) used = 0;
                }
                y += gap;
                rows?.Add(wrapped[i][r] with { Page = page, Top = y });
                y += line;
            }
            if (kind == BlockKind.SectionHeading) y += RuleHeight;
            result?.Add(new FitBlock(source[i].Block, used, line, spec.Size(kind), rows!));
            previous = kind;
        }
        return new Paged(page + 1, Math.Max(0, textHeight - y), result);
    }

    /// <summary>One block cut into words whose widths are known for a font size of 1, so it can be wrapped at any size.</summary>
    private sealed class Source
    {
        private readonly record struct Word(string Text, bool Bold, bool SpaceBefore, double Unit);

        public Block Block { get; }
        private readonly List<Word> _words = [];
        private readonly string? _right;

        public Source(Block block, FontMeasure measure)
        {
            Block = block;
            var bold = block.Kind is BlockKind.Name or BlockKind.SectionHeading or BlockKind.EntryHeading;
            var text = block.Kind == BlockKind.SectionHeading ? block.Text.ToUpperInvariant() : block.Text;
            if (block.Lead is not null) Add(block.Lead, true, measure);
            Add(text, bold, measure);
            _right = block.Right is null ? null : measure.Clean(block.Right, false);
        }

        private void Add(string text, bool bold, FontMeasure measure)
        {
            foreach (var word in text.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries))
            {
                // Word may also start a new line after a hyphen inside a word ("high-volume").
                var start = 0;
                var first = true;
                for (var i = 1; i < word.Length - 1; i++)
                {
                    if (word[i] != '-' || !char.IsLetter(word[i - 1]) || !char.IsLetter(word[i + 1])) continue;
                    Push(word[start..(i + 1)], first);
                    first = false;
                    start = i + 1;
                }
                Push(word[start..], first);
            }

            void Push(string part, bool spaceBefore)
            {
                var clean = measure.Clean(part, bold);
                _words.Add(new Word(clean, bold, spaceBefore && _words.Count > 0, measure.Unit(clean, bold)));
            }
        }

        public List<FitRow> Wrap(FitSpec spec, double textWidth, FontMeasure measure, ref int closeCalls)
        {
            var size = spec.Size(Block.Kind);
            var room = textWidth - (Block.Kind == BlockKind.Bullet ? BulletIndent : 0);
            var width = room - WidthSafety;
            var close = 0;
            var rows = new List<List<Word>> { new() };
            double used = 0;

            void Place(Word word)
            {
                var space = word.SpaceBefore && rows[^1].Count > 0 ? measure.Unit(" ", rows[^1][^1].Bold) * size : 0;
                var needed = used + space + word.Unit * size;
                if (rows[^1].Count > 0 && Math.Abs(needed - room) < CloseCall) close++;
                if (rows[^1].Count > 0 && needed > width)
                {
                    rows.Add([]);
                    needed = word.Unit * size;
                }
                rows[^1].Add(word);
                used = needed;
            }

            foreach (var word in _words)
            {
                if (word.Unit * size <= width) { Place(word); continue; }
                // A word wider than the line is cut into pieces that fit.
                var start = 0;
                for (var end = 1; end <= word.Text.Length; end++)
                {
                    if (end < word.Text.Length && measure.Unit(word.Text[start..(end + 1)], word.Bold) * size <= width) continue;
                    var part = word.Text[start..end];
                    Place(new Word(part, word.Bold, start == 0 && word.SpaceBefore, measure.Unit(part, word.Bold)));
                    start = end;
                }
            }

            FitPiece? right = _right is null ? null : new FitPiece(_right, false, measure.Unit(_right, false) * size);
            var result = new List<FitRow>(rows.Count + 1);
            for (var r = 0; r < rows.Count; r++)
            {
                if (rows[r].Count == 0 && (rows.Count > 1 || right is not null)) continue;
                result.Add(new FitRow(Pieces(rows[r], size, measure), null, 0, 0));
            }
            if (right is { } dates)
            {
                // The dates go at the right-hand end of the heading's last line when there is room, as a tab does in Word.
                var lastWidth = result.Count == 0 ? 0 : result[^1].Pieces.Sum(p => p.Width);
                if (result.Count > 0 && Math.Abs(lastWidth + MinTabGap + dates.Width - width) < MinTabGap / 2) close++;
                if (result.Count > 0 && lastWidth + MinTabGap + dates.Width <= width) result[^1] = result[^1] with { Right = dates };
                else result.Add(new FitRow([], dates, 0, 0));
            }
            if (result.Count == 0) result.Add(new FitRow([], null, 0, 0));
            closeCalls += close;
            return result;
        }

        /// <summary>Joins neighbouring words in the same font into one piece, with real spaces between them.</summary>
        private static List<FitPiece> Pieces(List<Word> row, double size, FontMeasure measure)
        {
            var pieces = new List<FitPiece>();
            var text = new StringBuilder();
            for (var i = 0; i < row.Count; i++)
            {
                if (i > 0 && row[i].SpaceBefore)
                {
                    // The space belongs to the font of the word before it.
                    text.Append(' ');
                }
                if (i > 0 && row[i].Bold != row[i - 1].Bold) Flush(row[i - 1].Bold);
                text.Append(row[i].Text);
            }
            if (row.Count > 0) Flush(row[^1].Bold);
            return pieces;

            void Flush(bool bold)
            {
                var value = text.ToString();
                pieces.Add(new FitPiece(value, bold, measure.Unit(value, bold) * size));
                text.Clear();
            }
        }
    }
}

/// <summary>
/// Letter widths of the fonts the files are written in: Liberation Sans for Arial and Carlito for Calibri,
/// which were drawn to have the same widths, so text measured here breaks where Word breaks it.
/// </summary>
internal sealed class FontMeasure
{
    private readonly PdfPageBuilder _page;
    private readonly PdfDocumentBuilder.AddedFont _regular, _bold;
    private readonly System.Collections.Concurrent.ConcurrentDictionary<(char, bool), double> _units = new();
    private readonly Lock _gate = new();
    private static readonly System.Collections.Concurrent.ConcurrentDictionary<string, FontMeasure> Shared = new(StringComparer.OrdinalIgnoreCase);

    /// <summary>The measure for a font family. Loading a font is slow and its widths never change, so one is kept per family.</summary>
    public static FontMeasure For(string family) => Shared.GetOrAdd(family, f => new FontMeasure(f));

    private FontMeasure(string family)
    {
        var builder = new PdfDocumentBuilder();
        var (regular, bold) = PdfWriter.FontFiles(family);
        _regular = builder.AddTrueTypeFont(regular);
        _bold = builder.AddTrueTypeFont(bold);
        _page = builder.AddPage(PdfPageSize.Letter);
    }

    /// <summary>The text with every character the font cannot draw replaced by "?".</summary>
    public string Clean(string text, bool bold) =>
        string.Create(text.Length, (text, bold, this), static (span, s) =>
        {
            for (var i = 0; i < span.Length; i++) span[i] = s.Item3.Char(s.text[i], s.bold) >= 0 ? s.text[i] : '?';
        });

    /// <summary>The width of the text at a font size of 1.</summary>
    public double Unit(string text, bool bold)
    {
        double total = 0;
        foreach (var ch in text) total += Math.Max(0, Char(ch, bold) >= 0 ? Char(ch, bold) : Char('?', bold));
        return total;
    }

    private double Char(char ch, bool bold)
    {
        if (_units.TryGetValue((ch, bold), out var known)) return known;
        double width = -1;
        try
        {
            if (!char.IsControl(ch) && !char.IsSurrogate(ch))
            {
                lock (_gate) // the page builder is not made for use from several requests at once
                {
                    var letters = _page.MeasureText(ch.ToString(), 1000, new PdfPoint(0, 0), bold ? _bold : _regular);
                    if (letters.Count == 1) width = (double)(letters[0].EndBaseLine.X - letters[0].StartBaseLine.X) / 1000;
                }
            }
        }
        catch (Exception e) when (e is InvalidOperationException or ArgumentException or KeyNotFoundException)
        {
            width = -1;
        }
        return _units[(ch, bold)] = width;
    }
}
