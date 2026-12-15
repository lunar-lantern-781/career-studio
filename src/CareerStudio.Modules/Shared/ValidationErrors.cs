namespace CareerStudio.Modules.Shared;

/// <summary>Collects structural validation errors keyed by JSON-style path.</summary>
public sealed class ValidationErrors
{
    private readonly Dictionary<string, List<string>> _errors = new(StringComparer.Ordinal);

    public bool IsValid => _errors.Count == 0;
    public IReadOnlyDictionary<string, string[]> ToDictionary() => _errors.ToDictionary(e => e.Key, e => e.Value.ToArray());

    public void Add(string path, string message)
    {
        if (!_errors.TryGetValue(path, out var list)) _errors[path] = list = [];
        list.Add(message);
    }

    public void Merge(ValidationErrors other)
    {
        foreach (var (path, messages) in other._errors)
            foreach (var m in messages) Add(path, m);
    }

    /// <summary>Adds another set of errors under a path, e.g. <c>experience[2].</c>.</summary>
    public void Merge(ValidationErrors other, string prefix)
    {
        foreach (var (path, messages) in other._errors)
            foreach (var m in messages) Add(prefix + path, m);
    }
}
