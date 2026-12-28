using System.IO.Compression;
using System.Text;
using CareerStudio.Modules.Shared;
using DocumentFormat.OpenXml;
using DocumentFormat.OpenXml.Packaging;
using DocumentFormat.OpenXml.Wordprocessing;
using UglyToad.PdfPig;
using UglyToad.PdfPig.DocumentLayoutAnalysis.TextExtractor;

namespace CareerStudio.Modules.Profiles.BusinessObjects;

public enum ResumeFileKind { Docx, Pdf }

/// <summary>
/// Turns an uploaded resume into plain text, in memory. The file is untrusted input: its type is
/// decided from its first bytes (not its name), and size, page and expansion limits are enforced
/// before any parsing. Nothing is written to disk.
/// </summary>
public static class ResumeTextReader
{
    public const int MaxBytes = 5 * 1024 * 1024;
    public const int MaxChars = 60_000;
    public const int MaxPdfPages = 15;
    private const long MaxDocxPartBytes = 20 * 1024 * 1024; // uncompressed, for pictures and the like
    private const int MaxDocxEntries = 2_000;
    /// <summary>The most text-bearing XML one part may hold, uncompressed. A long resume's document is well under a megabyte.</summary>
    public const int MaxDocxXmlPartBytes = 4 * 1024 * 1024;
    /// <summary>The most all of a file's XML parts may hold together, uncompressed.</summary>
    public const int MaxDocxXmlBytes = 12 * 1024 * 1024;
    /// <summary>The most paragraphs the document may have. A three-page resume has a few hundred.</summary>
    public const int MaxDocxParagraphs = 6_000;
    /// <summary>How deeply its XML may be nested. Word's own files stay under thirty.</summary>
    public const int MaxDocxDepth = 128;
    public static readonly IReadOnlyList<string> AcceptedExtensions = [".docx", ".pdf"];

    /// <summary>The file type according to its leading bytes, or null if it is neither a PDF nor a zip-based document.</summary>
    public static ResumeFileKind? Detect(ReadOnlySpan<byte> content)
    {
        if (content.StartsWith("%PDF-"u8)) return ResumeFileKind.Pdf;
        if (content.StartsWith("PK\u0003\u0004"u8)) return ResumeFileKind.Docx;
        return null;
    }

    /// <summary>Plain text with one line per paragraph. Throws <see cref="UnreadableFileException"/> for anything that cannot be read.</summary>
    public static string Read(byte[] content, ResumeFileKind kind)
    {
        string text;
        try
        {
            text = kind == ResumeFileKind.Pdf ? ReadPdfWithin(content, PdfTimeLimit) : ReadDocx(content);
        }
        catch (AppException) { throw; }
        catch (Exception)
        {
            // Parser exceptions describe internals of a hostile or damaged file; none of that is useful to the user.
            throw new UnreadableFileException(kind == ResumeFileKind.Pdf
                ? "This PDF could not be read. It may be damaged or password-protected."
                : "This file could not be read as a Word document. Save it as .docx or PDF and try again.");
        }

        text = Tidy(text);
        if (text.Length < 40)
            throw new UnreadableFileException(kind == ResumeFileKind.Pdf
                ? "No text was found in this PDF. If it is a scan, upload the Word version instead."
                : "No text was found in this document. If it is made of images, upload a Word version or a PDF with selectable text.");
        return text;
    }

    private static string ReadDocx(byte[] content)
    {
        CheckDocx(content);

        using var doc = WordprocessingDocument.Open(new MemoryStream(content, writable: false), isEditable: false);
        var main = doc.MainDocumentPart ?? throw new UnreadableFileException("No text was found in this document. If it is made of images, upload a Word version or a PDF with selectable text.");
        var sb = new StringBuilder();

        // Names and contact details are often placed in the page header.
        foreach (var header in main.HeaderParts)
            if (header.Header is { } h) AppendParagraphs(sb, h);
        if (main.Document?.Body is { } body) AppendParagraphs(sb, body);
        return sb.ToString();
    }

    /// <summary>
    /// Refuses a Word file that is built to exhaust the server before anything opens it in full. A .docx is a zip:
    /// a few kilobytes can unpack to a document of millions of paragraphs, or one nested thousands deep, and the
    /// library that reads Word files builds all of it in memory. So the XML parts are unpacked here first,
    /// counting as they go and stopping at the limits (the sizes a zip declares are not trusted), and the main
    /// document is read once as plain XML to count its paragraphs and its depth.
    /// </summary>
    public static void CheckDocx(byte[] content)
    {
        static UnreadableFileException TooLarge() => new("This document is too large to read.");
        using var zip = new ZipArchive(new MemoryStream(content, writable: false), ZipArchiveMode.Read);
        if (zip.Entries.Count > MaxDocxEntries || zip.Entries.Any(e => e.Length > MaxDocxPartBytes)) throw TooLarge();
        if (zip.GetEntry("word/document.xml") is null)
            throw new UnreadableFileException("This file is not a Word document. Upload a .docx or PDF file.");

        long total = 0;
        var buffer = new byte[81920];
        foreach (var entry in zip.Entries.Where(e => e.FullName.EndsWith(".xml", StringComparison.OrdinalIgnoreCase) || e.FullName.EndsWith(".rels", StringComparison.OrdinalIgnoreCase)))
        {
            var main = entry.FullName.Equals("word/document.xml", StringComparison.OrdinalIgnoreCase);
            using var part = main ? new MemoryStream() : null;
            using var stream = entry.Open();
            long size = 0;
            int read;
            while ((read = stream.Read(buffer, 0, buffer.Length)) > 0)
            {
                size += read;
                total += read;
                if (size > MaxDocxXmlPartBytes || total > MaxDocxXmlBytes) throw TooLarge();
                part?.Write(buffer, 0, read);
            }
            if (part is null) continue;

            part.Position = 0;
            var settings = new System.Xml.XmlReaderSettings { DtdProcessing = System.Xml.DtdProcessing.Prohibit, XmlResolver = null, MaxCharactersInDocument = MaxDocxXmlPartBytes, IgnoreComments = true };
            using var xml = System.Xml.XmlReader.Create(part, settings);
            var paragraphs = 0;
            while (xml.Read())
            {
                if (xml.Depth > MaxDocxDepth) throw TooLarge();
                if (xml.NodeType == System.Xml.XmlNodeType.Element && xml.LocalName == "p" && ++paragraphs > MaxDocxParagraphs) throw TooLarge();
            }
        }
    }

    private static void AppendParagraphs(StringBuilder sb, OpenXmlElement root)
    {
        foreach (var paragraph in root.Descendants<Paragraph>())
        {
            if (sb.Length >= MaxChars) return;
            foreach (var node in paragraph.Descendants())
            {
                switch (node)
                {
                    case Text t: sb.Append(t.Text); break;
                    case TabChar: sb.Append('\t'); break;
                    case Break: sb.Append('\n'); break;
                }
            }
            sb.Append('\n');
        }
    }

    /// <summary>How long reading one PDF may take. A resume reads in well under a second.</summary>
    public static readonly TimeSpan PdfTimeLimit = TimeSpan.FromSeconds(15);

    /// <summary>
    /// Reads a PDF's text, giving up after the time given. A PDF can be built so that a page's content takes
    /// very long to unpack or work through, and the library that reads it has no limit of its own and cannot be
    /// stopped part-way. So the person is answered in time; the reading itself runs out on a background thread.
    /// This bounds the wait, not the work: it is a second line behind the limit on uploads a minute.
    /// </summary>
    public static string ReadPdfWithin(byte[] content, TimeSpan limit)
    {
        var reading = Task.Run(() => ReadPdf(content));
        if (!reading.Wait(limit))
        {
            // Whatever it ends in later is nobody's concern now.
            _ = reading.ContinueWith(t => _ = t.Exception, TaskContinuationOptions.OnlyOnFaulted);
            throw new UnreadableFileException("This PDF took too long to read. Save it again as a PDF, or upload the Word version instead.");
        }
        return reading.GetAwaiter().GetResult();
    }

    private static string ReadPdf(byte[] content)
    {
        using var pdf = PdfDocument.Open(content);
        var sb = new StringBuilder();
        foreach (var page in pdf.GetPages().Take(MaxPdfPages))
        {
            if (sb.Length >= MaxChars) break;
            sb.Append(ContentOrderTextExtractor.GetText(page)).Append('\n');
        }
        return sb.ToString();
    }

    /// <summary>Unifies line breaks, removes control characters, trims each line and drops empty ones.</summary>
    internal static string Tidy(string text)
    {
        if (text.Length > MaxChars) text = text[..MaxChars];
        var lines = text.Replace("\r\n", "\n").Replace('\r', '\n').Split('\n')
            .Select(l => Resumes.BusinessObjects.TextSanitizer.SingleLine(l.Replace(' ', ' ')))
            .Select(l => string.Join(' ', l.Split(' ', StringSplitOptions.RemoveEmptyEntries)))
            .Where(l => l.Length > 0);
        return string.Join('\n', lines);
    }
}
