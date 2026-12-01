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
/// It is all or nothing. If any change cannot be placed with certainty (the paragraph is not found, or a
/// skills list is not laid out in a way that can be rewritten safely), no file is produced and the caller
/// falls back to the standard layout: a file that silently lacks an accepted change would be worse.
/// </summary>
public static class DocxTailor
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
                var added = now.Bullets.Where(b => !known.Contains(b.Id) && Key(b.Text).Length > 0).Select(b => b.Text).ToList();
                Paragraph? lastBullet = null;
                foreach (var bullet in entry.Bullets)
                {
                    var changed = nowBullets.TryGetValue(bullet.Id, out var text) && text != bullet.Text;
                    if (changed)
                    {
                        total++;
                        lastBullet = ReplaceParagraph(paragraphs, used, bullet.Text, text!);
                        if (lastBullet is not null) placed++;
                    }
                    // Unchanged points are only looked up when a new point has to be placed after them.
                    else if (added.Count > 0) lastBullet = Find(paragraphs, used, bullet.Text);
                }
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
        }
        return new Result(placed == total ? stream.ToArray() : null, placed, total);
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

    private static Paragraph? Find(List<Paragraph> paragraphs, HashSet<Paragraph> used, string wording)
    {
        var key = Key(wording);
        if (key.Length == 0) return null;
        var found = paragraphs.FirstOrDefault(p => !used.Contains(p) && Key(TextOf(p)) == key);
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
