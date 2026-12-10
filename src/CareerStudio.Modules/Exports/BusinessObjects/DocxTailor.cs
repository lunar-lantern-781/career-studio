using System.Text;
using CareerStudio.Modules.Resumes.BusinessObjects;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;

namespace CareerStudio.Modules.Exports.BusinessObjects;

/// <summary>
/// Makes a tailored copy of the person's own Word file: the wording that changed between two versions of the
/// resume content is changed in the same paragraphs of the file, and nothing else is touched, so fonts,
/// spacing, layout and headings stay exactly as the person made them.
/// A bullet point added to a position is written as a copy of that position's last bullet paragraph, placed
/// straight after it, so it takes the same bullet mark, indent and font.
/// Two deliberate changes are made to the look of the file: bullet points with a hand-typed mark are lined up
/// (<see cref="AlignBullets"/>), and running text is set flush with both margins (<see cref="Justify"/>).
/// It is all or nothing. If any change cannot be placed with certainty (the paragraph is not found, or a
/// skills list is not laid out in a way that can be rewritten safely), no file is produced and the caller
/// falls back to the standard layout: a file that silently lacks an accepted change would be worse.
/// </summary>
public static partial class DocxTailor
{
    /// <param name="File">The edited copy, or null when at least one change could not be placed.</param>
    /// <param name="Placed">How many changes were found a place in the file.</param>
    /// <param name="Total">How many changes there were.</param>
    public sealed record Result(byte[]? File, int Placed, int Total);

    private static readonly string[] Separators = [",", "|", "•", "·", ";", "/"];

    /// <summary>How many of the resume's bullet points and summary paragraphs can be found in the file: a check that it is the same resume.</summary>
    public static (int Found, int Total) Recognise(byte[] original, ResumeContent content)
    {
        using var stream = new MemoryStream(original, writable: false);
        using var doc = WordprocessingDocument.Open(stream, false);
        var paragraphs = Paragraphs(doc);
        var used = new HashSet<Paragraph>();
        var texts = Wording(content).ToList();
        return (texts.Count(t => Find(paragraphs, used, t) is not null), texts.Count);
    }

    /// <summary>The same check against plain text, for a file that cannot be edited (a PDF): how many of the resume's lines appear in it.</summary>
    public static (int Found, int Total) Recognise(string fileText, ResumeContent content)
    {
        var all = Key(fileText);
        var texts = Wording(content).ToList();
        return (texts.Count(t => all.Contains(Key(t), StringComparison.Ordinal)), texts.Count);
    }

    public static Result Apply(byte[] original, ResumeContent before, ResumeContent after)
    {
        using var stream = new MemoryStream();
        stream.Write(original);
        int placed = 0, total = 0;
        using (var doc = WordprocessingDocument.Open(stream, true))
        {
            var paragraphs = Paragraphs(doc);
            var used = new HashSet<Paragraph>();
            var afterEntries = after.Sections.SelectMany(s => s.Entries).ToDictionary(e => e.Id, StringComparer.Ordinal);

            foreach (var section in before.Sections)
            foreach (var entry in section.Entries)
            {
                if (!afterEntries.TryGetValue(entry.Id, out var now)) continue;

                if (section.Type == SectionTypes.Skills)
                {
                    var was = entry.Bullets.Select(b => b.Text).ToList();
                    var items = now.Bullets.Select(b => b.Text).ToList();
                    if (was.SequenceEqual(items, StringComparer.Ordinal)) continue;
                    total++;
                    if (RewriteSkills(paragraphs, used, was, items)) placed++;
                    continue;
                }

                var summaryWas = entry.Field(SectionTypes.Fields.Text);
                var summaryNow = now.Field(SectionTypes.Fields.Text);
                if (summaryWas != summaryNow)
                {
                    total++;
                    if (ReplaceParagraph(paragraphs, used, summaryWas, summaryNow) is not null) placed++;
                }

                var nowBullets = now.Bullets.ToDictionary(b => b.Id, b => b.Text, StringComparer.Ordinal);
                var known = entry.Bullets.Select(b => b.Id).ToHashSet(StringComparer.Ordinal);
                var removed = new List<Paragraph>();
                var added = now.Bullets.Where(b => !known.Contains(b.Id) && Key(b.Text).Length > 0).Select(b => b.Text).ToList();
                Paragraph? lastBullet = null;
                foreach (var bullet in entry.Bullets)
                {
                    if (!nowBullets.ContainsKey(bullet.Id))
                    {
                        // A point taken out: its paragraph goes, once everything else has been placed.
                        total++;
                        if (Find(paragraphs, used, bullet.Text) is { } gone) { removed.Add(gone); placed++; }
                        continue;
                    }
                    // A closing "Environment: …" line is not a bullet point: new points go before it, in the style of the points.
                    var closing = TechLine(bullet.Text);
                    var previousBullet = lastBullet;
                    var changed = nowBullets.TryGetValue(bullet.Id, out var text) && text != bullet.Text;
                    if (changed)
                    {
                        total++;
                        lastBullet = ReplaceParagraph(paragraphs, used, bullet.Text, text!);
                        if (lastBullet is not null) placed++;
                    }
                    // Unchanged points are only looked up when a new point has to be placed after them.
                    else if (added.Count > 0) lastBullet = Find(paragraphs, used, bullet.Text);
                    if (closing && previousBullet is not null) lastBullet = previousBullet;
                }
                foreach (var paragraph in removed) paragraph.Remove();
                foreach (var text in added)
                {
                    total++;
                    if (lastBullet is null) continue;
                    var copy = (Paragraph)lastBullet.CloneNode(true);
                    var current = TextOf(copy);
                    var keep = 0;
                    while (keep < current.Length && !char.IsLetterOrDigit(current[keep])) keep++;
                    SetText(copy, keep, text.Trim());
                    lastBullet.InsertAfterSelf(copy);
                    lastBullet = copy;
                    placed++;
                }
            }
            // A position that is in the new content and not in the old was added by the person for this job.
            var existing = before.Sections.SelectMany(s => s.Entries).Select(e => e.Id).ToHashSet(StringComparer.Ordinal);
            foreach (var section in after.Sections.Where(s => s.Type == SectionTypes.Experience))
            for (var i = 0; i < section.Entries.Count; i++)
            {
                if (existing.Contains(section.Entries[i].Id)) continue;
                total++;
                var next = section.Entries.Skip(i + 1).FirstOrDefault(e => existing.Contains(e.Id));
                var previous = section.Entries.Take(i).LastOrDefault(e => existing.Contains(e.Id));
                if (InsertPosition(Paragraphs(doc), section.Entries[i], next ?? previous, before: next is not null)) placed++;
            }

            AlignBullets(doc, paragraphs.Concat(Paragraphs(doc)).Distinct());
            Justify(Paragraphs(doc));
        }
        return new Result(placed == total ? stream.ToArray() : null, placed, total);
    }

    /// <summary>
    /// Writes a new position into the file in the look of a neighbouring one: that position's heading lines are
    /// copied with the title, employer, client, location and dates replaced (the dates in the same style, such
    /// as "JAN 2026 - PRESENT"), and one of its bullet paragraphs is copied for each new point. Returns false,
    /// changing nothing, unless the neighbour's heading and its dates are found with certainty.
    /// </summary>
    private static bool InsertPosition(List<Paragraph> paragraphs, ResumeEntry added, ResumeEntry? neighbour, bool before)
    {
        if (neighbour is null) return false;
        Paragraph? ByText(string text) => Key(text).Length == 0 ? null : paragraphs.FirstOrDefault(p => Key(TextOf(p)) == Key(text));
        var points = neighbour.Bullets.Select(b => ByText(b.Text)).Where(p => p is not null).Select(p => p!).ToList();
        var model = neighbour.Bullets.Where(b => !TechLine(b.Text)).Select(b => ByText(b.Text)).FirstOrDefault(p => p is not null);
        if (model is null || points.Count == 0) return false;
        var first = points.Min(paragraphs.IndexOf);
        var last = points.Max(paragraphs.IndexOf);

        string Was(string field) => neighbour.Field(field).Trim();
        string Now(string field) => added.Field(field).Trim();
        string[] fields = [SectionTypes.Fields.Title, SectionTypes.Fields.Employer, SectionTypes.Fields.Client, SectionTypes.Fields.Location];
        bool Heading(Paragraph p)
        {
            var text = TextOf(p);
            return text.Trim().Length > 0 && (DateRange().IsMatch(text) || fields.Any(f => Was(f).Length >= 3 && text.Contains(Was(f), StringComparison.OrdinalIgnoreCase)));
        }
        var heading = new List<Paragraph>();
        for (var i = first - 1; i >= 0 && heading.Count < 4 && Heading(paragraphs[i]); i--) heading.Insert(0, paragraphs[i]);
        if (heading.Count == 0) return false;

        var copies = new List<Paragraph>();
        bool named = false, dated = false;
        foreach (var line in heading)
        {
            var copy = (Paragraph)line.CloneNode(true);
            foreach (var field in fields)
            {
                if (Was(field).Length < 3) continue;
                var at = TextOf(copy).IndexOf(Was(field), StringComparison.OrdinalIgnoreCase);
                if (at < 0) continue;
                ReplaceRange(copy, at, Was(field).Length, Now(field));
                named |= field is SectionTypes.Fields.Title or SectionTypes.Fields.Employer;
            }
            if (DateRange().Match(TextOf(copy)) is { Success: true } dates)
            {
                ReplaceRange(copy, dates.Index, dates.Length, DatesLike(dates, Now(SectionTypes.Fields.Start), Now(SectionTypes.Fields.End), Now(SectionTypes.Fields.Current) == "true"));
                dated = true;
            }
            copies.Add(copy);
        }
        if (!named || !dated) return false;

        foreach (var bullet in added.Bullets.Where(b => Key(b.Text).Length > 0))
        {
            var copy = (Paragraph)model.CloneNode(true);
            var current = TextOf(copy);
            var keep = 0;
            while (keep < current.Length && !char.IsLetterOrDigit(current[keep])) keep++;
            SetText(copy, keep, bullet.Text.Trim());
            copies.Add(copy);
        }

        if (before) foreach (var copy in copies) heading[0].InsertBeforeSelf(copy);
        else
        {
            var anchor = paragraphs[last];
            foreach (var copy in copies) { anchor.InsertAfterSelf(copy); anchor = copy; }
        }
        return true;
    }

    /// <summary>The new dates written the way the file writes dates: its month style, capitals, separator and word for "now".</summary>
    private static string DatesLike(System.Text.RegularExpressions.Match sample, string start, string end, bool current)
    {
        var from = sample.Groups["a"].Value;
        var to = sample.Groups["b"].Value;
        var upper = from.Any(char.IsLetter) ? from.Where(char.IsLetter).All(char.IsUpper) : to.Where(char.IsLetter).All(char.IsUpper) && to.Any(char.IsLetter);
        string Month(string value)
        {
            if (!DateTime.TryParseExact(value, "yyyy-MM", System.Globalization.CultureInfo.InvariantCulture, System.Globalization.DateTimeStyles.None, out var date)) return value;
            string text;
            if (from.Contains('/')) text = date.ToString(from.IndexOf('/') == 1 ? "M/yyyy" : "MM/yyyy", System.Globalization.CultureInfo.InvariantCulture);
            else if (!from.Any(char.IsLetter)) text = date.ToString("yyyy", System.Globalization.CultureInfo.InvariantCulture);
            else
            {
                var name = new string(from.TakeWhile(c => char.IsLetter(c)).ToArray());
                var month = date.ToString(name.Length <= 4 ? "MMM" : "MMMM", System.Globalization.CultureInfo.InvariantCulture);
                var between = from[name.Length..].TrimEnd("0123456789".ToCharArray()); // ". " or ", " or " "
                text = month + (between.Length > 0 ? between : " ") + date.ToString("yyyy", System.Globalization.CultureInfo.InvariantCulture);
            }
            return upper ? text.ToUpperInvariant() : text;
        }
        var now = to.Any(char.IsLetter) && !to.Any(char.IsDigit) ? to : upper ? "PRESENT" : "Present";
        return Month(start) + sample.Groups["sep"].Value + (current ? now : Month(end));
    }

    // Month names are spelled out so that a title running straight into the date (they are separated by a tab, which is not text) is not taken for part of it.
    [System.Text.RegularExpressions.GeneratedRegex(@"(?<a>(?:(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?,?\s+)?(?:19|20)\d{2}|\d{1,2}/(?:19|20)\d{2})(?<sep>\s*(?:-|–|—|to)\s*)(?<b>(?:(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?,?\s+)?(?:19|20)\d{2}|\d{1,2}/(?:19|20)\d{2}|present|current|now|till date|to date)", System.Text.RegularExpressions.RegexOptions.IgnoreCase)]
    private static partial System.Text.RegularExpressions.Regex DateRange();

    /// <summary>Replaces <paramref name="length"/> characters of the paragraph's text from <paramref name="start"/>, leaving everything else, and its formatting, as it is.</summary>
    private static void ReplaceRange(Paragraph paragraph, int start, int length, string text)
    {
        var position = 0;
        var written = false;
        foreach (var piece in paragraph.Descendants<Text>().ToList())
        {
            var size = piece.Text.Length;
            var from = Math.Max(start - position, 0);
            var to = Math.Min(start + length - position, size);
            if (!written && start >= position && start <= position + size && (start < position + size || length == 0))
            {
                piece.Text = piece.Text[..from] + text + piece.Text[Math.Max(to, from)..];
                piece.Space = DocumentFormat.OpenXml.SpaceProcessingModeValues.Preserve;
                written = true;
            }
            else if (written && to > 0 && from < to)
            {
                piece.Text = piece.Text[to..];
                piece.Space = DocumentFormat.OpenXml.SpaceProcessingModeValues.Preserve;
            }
            position += size;
        }
    }

    private static bool TechLine(string text)
    {
        var start = text.TrimStart();
        return new[] { "environment", "technologies", "technology", "tech stack", "technical stack", "tools", "skills used" }
            .Any(label => start.StartsWith(label, StringComparison.OrdinalIgnoreCase) && start[label.Length..].TrimStart().StartsWith(':'));
    }

    /// <summary>
    /// Sets running text flush with both margins, so the right-hand edge of the page is straight rather than
    /// ragged. Only paragraphs long enough to wrap and not already centred, right-aligned or justified are
    /// changed; Word leaves the last line of a paragraph, and anything on one line, as it was.
    /// </summary>
    private static void Justify(IEnumerable<Paragraph> paragraphs)
    {
        foreach (var paragraph in paragraphs)
        {
            if (TextOf(paragraph).Length < 90) continue;
            var properties = paragraph.ParagraphProperties ??= new ParagraphProperties();
            var current = properties.Justification?.Val?.Value;
            if (current is not null && current != JustificationValues.Left && current != JustificationValues.Start) continue;
            properties.Justification = new Justification { Val = JustificationValues.Both };
        }
    }

    private const string BulletMarks = "•▪◦●○■□‣·∙–-*";

    /// <summary>
    /// Lines up bullet points whose mark was typed by hand. A typed "• " is rarely as wide as the paragraph's
    /// hanging indent, so the first line of each point starts a little to the left of the lines under it. The
    /// space after the mark is replaced by a tab, which Word stops exactly at the hanging indent, so every line
    /// of the point starts at the same place. Only done where the indent is clearly wider than the mark;
    /// real Word lists and everything else are left alone.
    /// </summary>
    private static void AlignBullets(WordprocessingDocument doc, IEnumerable<Paragraph> paragraphs)
    {
        var defaultSize = doc.MainDocumentPart?.StyleDefinitionsPart?.Styles?.DocDefaults?.RunPropertiesDefault?.RunPropertiesBaseStyle?.FontSize?.Val?.Value;
        foreach (var paragraph in paragraphs)
        {
            var indent = paragraph.ParagraphProperties?.Indentation;
            if (paragraph.ParagraphProperties?.NumberingProperties is not null) continue;
            if (!int.TryParse(indent?.Hanging?.Value, out var hanging) || !int.TryParse(indent?.Left?.Value ?? indent?.Start?.Value, out var left) || hanging > left) continue;

            var pieces = paragraph.Descendants<Text>().Where(t => t.Text.Length > 0).ToList();
            if (pieces.Count == 0 || !BulletMarks.Contains(pieces[0].Text[0])) continue;
            var mark = pieces[0];
            if (mark.Parent is not Run run || run.Elements<TabChar>().Any()) continue;
            var text = string.Concat(pieces.Select(t => t.Text));
            var spaces = 0;
            while (1 + spaces < text.Length && text[1 + spaces] is ' ' or '\u00A0') spaces++;
            if (spaces == 0 || 1 + spaces >= text.Length) continue;

            // The mark must end before the indent, or the tab would jump to the next tab stop instead.
            var halfPoints = int.TryParse(run.RunProperties?.FontSize?.Val?.Value ?? defaultSize, out var size) ? size : 22;
            if (hanging < 0.6 * halfPoints * 10) continue;

            var rest = mark.Text[1..];
            mark.Text = mark.Text[..1];
            mark.Space = null;
            var tab = new TabChar();
            mark.InsertAfterSelf(tab);
            var remaining = spaces;
            var taken = Math.Min(remaining, rest.Length);
            rest = rest[taken..];
            remaining -= taken;
            if (rest.Length > 0) tab.InsertAfterSelf(new Text(rest) { Space = DocumentFormat.OpenXml.SpaceProcessingModeValues.Preserve });
            foreach (var piece in pieces.Skip(1))
            {
                if (remaining == 0) break;
                taken = Math.Min(remaining, piece.Text.Length);
                piece.Text = piece.Text[taken..];
                remaining -= taken;
            }
        }
    }

    private static IEnumerable<string> Wording(ResumeContent content) =>
        content.Sections.Where(s => s.Type != SectionTypes.Skills).SelectMany(s => s.Entries)
            .SelectMany(e => e.Bullets.Select(b => b.Text).Append(e.Field(SectionTypes.Fields.Text)))
            .Where(t => Key(t).Length > 0);

    private static List<Paragraph> Paragraphs(WordprocessingDocument doc) =>
        doc.MainDocumentPart?.Document?.Body?.Descendants<Paragraph>().ToList() ?? [];

    /// <summary>Letters and digits only, lower-cased: so spacing, bullet marks and punctuation do not prevent a match.</summary>
    private static string Key(string text)
    {
        var sb = new StringBuilder(text.Length);
        foreach (var ch in text.Normalize(NormalizationForm.FormKC))
            if (char.IsLetterOrDigit(ch) || ch is '#' or '+') sb.Append(char.ToLowerInvariant(ch));
        return sb.ToString();
    }

    private static string TextOf(Paragraph p) => string.Concat(p.Descendants<Text>().Select(t => t.Text));

    // The paragraphs of one file by their key, worked out once for the list. Looking a wording up by scanning every
    // paragraph, and working out each one's key again every time, is the number of points times the number of
    // paragraphs: a file with very many of both could keep the server busy for minutes. Only paragraphs already
    // taken (in `used`) are ever changed, and those are passed over, so what was worked out stays true.
    private static readonly System.Runtime.CompilerServices.ConditionalWeakTable<List<Paragraph>, Dictionary<string, List<Paragraph>>> ByKey = new();

    private static Paragraph? Find(List<Paragraph> paragraphs, HashSet<Paragraph> used, string wording)
    {
        var key = Key(wording);
        if (key.Length == 0) return null;
        var index = ByKey.GetValue(paragraphs, static list =>
        {
            var built = new Dictionary<string, List<Paragraph>>(StringComparer.Ordinal);
            foreach (var p in list)
            {
                var k = Key(TextOf(p));
                if (k.Length == 0) continue;
                if (!built.TryGetValue(k, out var same)) built[k] = same = [];
                same.Add(p);
            }
            return built;
        });
        // In the file's own order, as before: the first paragraph with this wording that is not yet taken.
        var found = index.TryGetValue(key, out var candidates) ? candidates.FirstOrDefault(p => !used.Contains(p)) : null;
        if (found is not null) used.Add(found);
        return found;
    }

    private static Paragraph? ReplaceParagraph(List<Paragraph> paragraphs, HashSet<Paragraph> used, string was, string now)
    {
        // Wording is one paragraph in the file. Text that spans several (a summary with line breaks) is not attempted.
        if (was.Contains('\n') || now.Contains('\n')) return null;
        if (Find(paragraphs, used, was) is not { } paragraph) return null;
        var text = TextOf(paragraph);
        // A bullet mark typed by hand ("• ", "- ") at the start stays where it is.
        var keep = 0;
        while (keep < text.Length && !char.IsLetterOrDigit(text[keep])) keep++;
        if (keep > 0 && was.Length > 0 && !char.IsLetterOrDigit(was.TrimStart()[0])) keep = 0;
        SetText(paragraph, keep, now.Trim());
        return paragraph;
    }

    /// <summary>
    /// Rewrites one skills group. Two layouts are understood: all items on one line with a separator (optionally
    /// after a "Label:"), or one item per paragraph. Items may be reordered and new ones added at the end.
    /// </summary>
    private static bool RewriteSkills(List<Paragraph> paragraphs, HashSet<Paragraph> used, List<string> was, List<string> now)
    {
        var wasKeys = was.Select(Key).ToList();
        if (wasKeys.Count == 0 || wasKeys.Any(k => k.Length == 0)) return false;

        // One line: "Technologies: Docker, C#, SQL Server"
        foreach (var paragraph in paragraphs.Where(p => !used.Contains(p)))
        {
            var text = TextOf(paragraph);
            if (!wasKeys.All(k => Key(text).Contains(k, StringComparison.Ordinal))) continue;
            var colon = text.IndexOf(':');
            var start = colon >= 0 && !wasKeys.Any(k => Key(text[..colon]).Contains(k, StringComparison.Ordinal)) ? colon + 1 : 0;
            var list = text[start..];
            foreach (var separator in Separators)
            {
                var parts = list.Split(separator, StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries);
                if (parts.Length != wasKeys.Count || !parts.Select(Key).Order(StringComparer.Ordinal).SequenceEqual(wasKeys.Order(StringComparer.Ordinal), StringComparer.Ordinal)) continue;
                var ending = list.TrimEnd().EndsWith('.') && !was[^1].EndsWith('.') ? "." : "";
                var joiner = separator == "," || separator == ";" ? separator + " " : $" {separator} ";
                SetText(paragraph, start, (start > 0 ? " " : "") + string.Join(joiner, now) + ending);
                used.Add(paragraph);
                return true;
            }
        }

        // One item per paragraph.
        var own = new List<Paragraph>();
        var taken = new HashSet<Paragraph>(used);
        foreach (var key in wasKeys)
        {
            var match = paragraphs.FirstOrDefault(p => !taken.Contains(p) && Key(TextOf(p)) == key);
            if (match is null) return false;
            taken.Add(match);
            own.Add(match);
        }
        own = own.OrderBy(paragraphs.IndexOf).ToList();
        if (now.Count < own.Count) return false; // removing items is not something tailoring does
        for (var i = 0; i < own.Count; i++) Rewrite(own[i], now[i]);
        var last = own[^1];
        foreach (var extra in now.Skip(own.Count))
        {
            var copy = (Paragraph)last.CloneNode(true);
            Rewrite(copy, extra);
            last.InsertAfterSelf(copy);
            last = copy;
        }
        used.UnionWith(own);
        return true;

        static void Rewrite(Paragraph p, string text)
        {
            var current = TextOf(p);
            var keep = 0;
            while (keep < current.Length && !char.IsLetterOrDigit(current[keep])) keep++;
            SetText(p, keep, text);
        }
    }

    /// <summary>
    /// Replaces the paragraph's text after its first <paramref name="keep"/> characters. The new text goes into
    /// the longest piece of the existing text (so it takes the formatting most of the paragraph had) and the other
    /// pieces after the kept part are emptied.
    /// </summary>
    private static void SetText(Paragraph paragraph, int keep, string text)
    {
        var pieces = paragraph.Descendants<Text>().ToList();
        if (pieces.Count == 0)
        {
            paragraph.AppendChild(new Run(new Text(text) { Space = DocumentFormat.OpenXml.SpaceProcessingModeValues.Preserve }));
            return;
        }

        // Split the piece the boundary falls in, so everything before `keep` is left exactly as it is.
        var position = 0;
        var tail = new List<Text>();
        foreach (var piece in pieces)
        {
            var length = piece.Text.Length;
            if (position >= keep) tail.Add(piece);
            else if (position + length > keep)
            {
                var run = piece.Ancestors<Run>().FirstOrDefault();
                var rest = piece.Text[(keep - position)..];
                piece.Text = piece.Text[..(keep - position)];
                piece.Space = DocumentFormat.OpenXml.SpaceProcessingModeValues.Preserve;
                if (run is not null)
                {
                    var copy = (Run)run.CloneNode(true);
                    copy.RemoveAllChildren<Text>();
                    foreach (var other in copy.ChildElements.Where(c => c is not RunProperties).ToList()) other.Remove();
                    var moved = new Text(rest) { Space = DocumentFormat.OpenXml.SpaceProcessingModeValues.Preserve };
                    copy.AppendChild(moved);
                    run.InsertAfterSelf(copy);
                    tail.Add(moved);
                }
            }
            position += length;
        }

        if (tail.Count == 0)
        {
            var lastRun = pieces[^1].Ancestors<Run>().FirstOrDefault();
            var added = new Text(text) { Space = DocumentFormat.OpenXml.SpaceProcessingModeValues.Preserve };
            if (lastRun is not null) lastRun.AppendChild(added); else pieces[^1].Text += text;
            return;
        }

        var target = tail.MaxBy(t => t.Text.Length)!;
        foreach (var piece in tail) piece.Text = "";
        target.Text = text;
        target.Space = DocumentFormat.OpenXml.SpaceProcessingModeValues.Preserve;
    }
}
