namespace CareerStudio.Modules.Exports.ExternalServices;

/// <summary>Private file storage for export artifacts. Keys are opaque and server-generated.</summary>
public interface IArtifactStore
{
    Task<StoredFile> SaveAsync(string key, Stream content, CancellationToken ct);
    Task<Stream> OpenReadAsync(string key, CancellationToken ct);
    Task<bool> ExistsAsync(string key, CancellationToken ct);
    Task DeleteAsync(string key, CancellationToken ct);
}

public sealed record StoredFile(string Key, long Bytes, string Sha256);
