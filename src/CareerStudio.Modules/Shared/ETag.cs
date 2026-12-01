namespace CareerStudio.Modules.Shared;

/// <summary>Opaque concurrency token derived from the SQL rowversion of a resume.</summary>
public static class ETag
{
    public static string From(byte[] rowVersion) => Convert.ToBase64String(rowVersion);

    /// <summary>Parses an If-Match header value (quoted or not; weak prefix tolerated).</summary>
    public static bool TryParse(string? header, out byte[] rowVersion)
    {
        rowVersion = [];
        if (string.IsNullOrWhiteSpace(header)) return false;
        var value = header.Trim();
        if (value.StartsWith("W/", StringComparison.Ordinal)) value = value[2..];
        value = value.Trim('"');
        if (value.Length is 0 or > 64) return false;
        var buffer = new byte[48];
        if (!Convert.TryFromBase64String(value, buffer, out var written) || written != 8) return false;
        rowVersion = buffer[..written];
        return true;
    }
}
