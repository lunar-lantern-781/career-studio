using System.Text;

namespace CareerStudio.Modules.Resumes.BusinessObjects;

/// <summary>
/// Makes user text safe to store and to embed in DOCX XML. Content is always treated as plain
/// text (never HTML); this only removes characters that cannot be represented, and unifies line breaks.
/// </summary>
public static class TextSanitizer
{
    public static string SingleLine(string? value) => Clean(value, keepLineBreaks: false);

    public static string MultiLine(string? value) => Clean(value, keepLineBreaks: true);

    private static string Clean(string? value, bool keepLineBreaks)
    {
        if (string.IsNullOrEmpty(value)) return "";

        var sb = new StringBuilder(value.Length);
        for (var i = 0; i < value.Length; i++)
        {
            var c = value[i];
            switch (c)
            {
                case '\r':
                    if (i + 1 < value.Length && value[i + 1] == '\n') i++;
                    sb.Append(keepLineBreaks ? '\n' : ' ');
                    break;
                case '\n':
                case '\u2028':
                case '\u2029':
                    sb.Append(keepLineBreaks ? '\n' : ' ');
                    break;
                case '\t':
                    sb.Append(' ');
                    break;
                default:
                    if (char.IsControl(c) || c is '\uFFFE' or '\uFFFF') break;
                    if (c is >= '\u202A' and <= '\u202E' or >= '\u2066' and <= '\u2069') break; // bidi overrides and isolates: they can make text read differently from how it is stored
                    if (char.IsHighSurrogate(c))
                    {
                        if (i + 1 < value.Length && char.IsLowSurrogate(value[i + 1]))
                        {
                            sb.Append(c).Append(value[++i]);
                        }
                        break; // unpaired surrogate dropped
                    }
                    if (char.IsLowSurrogate(c)) break;
                    sb.Append(c);
                    break;
            }
        }

        if (!keepLineBreaks) return sb.ToString().Trim();

        // Trim trailing spaces per line and outer blank lines, keep inner line structure.
        var lines = sb.ToString().Split('\n').Select(l => l.TrimEnd());
        return string.Join('\n', lines).Trim();
    }
}
