using System.Security.Cryptography;
using System.Text;
using CareerStudio.Modules.Inbox.Managers;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Options;

namespace CareerStudio.Modules.Inbox.BusinessObjects;

/// <summary>
/// Sealing the permission Google gives for a mailbox before it is stored, and opening it again to read mail.
///
/// On a server it is sealed with a key that is not in the database (<c>Mail:TokenKey</c>, kept in the key
/// vault): AES-256 in GCM mode, a fresh nonce each time, so a copy of the database alone opens nothing and a
/// changed value is refused. Where no such key is given (a developer's machine) the application's ordinary
/// data-protection keys are used. What is stored says which, so each is opened the way it was sealed.
/// If the key is ever replaced, what was sealed with the old one cannot be opened: the person connects again.
/// </summary>
public sealed class TokenVault(IOptions<MailOptions> options, IDataProtectionProvider protection)
{
    public const string Purpose = "CareerStudio.Inbox.Gmail.v1";
    private const string Aes = "v1.";
    private const string Fallback = "dp.";
    private const int NonceBytes = 12;
    private const int TagBytes = 16;

    // Any long secret will do as the key: it is put through SHA-256 to make the 32 bytes AES-256 needs.
    private readonly byte[]? _key = MailOptions.Given(options.Value.TokenKey) is { Length: >= 32 } secret ? SHA256.HashData(Encoding.UTF8.GetBytes(secret)) : null;

    /// <summary>True when a key from outside the database is in use.</summary>
    public bool HasOwnKey => _key is not null;

    /// <summary>False when this copy must have a key of its own to seal with and has none: nothing may be sealed.</summary>
    public bool CanSeal => _key is not null || !options.Value.RequireTokenKey;

    public string Seal(string value)
    {
        if (!CanSeal) throw new CryptographicException("This copy must be given Mail:TokenKey before anything can be sealed.");
        if (_key is null) return Fallback + protection.CreateProtector(Purpose).Protect(value);
        var plain = Encoding.UTF8.GetBytes(value);
        var nonce = RandomNumberGenerator.GetBytes(NonceBytes);
        var cipher = new byte[plain.Length];
        var tag = new byte[TagBytes];
        using var aes = new AesGcm(_key, TagBytes);
        aes.Encrypt(nonce, plain, cipher, tag);
        return Aes + Convert.ToBase64String([.. nonce, .. tag, .. cipher]);
    }

    /// <summary>The value that was sealed. Throws <see cref="CryptographicException"/> when it cannot be opened, for any reason.</summary>
    public string Open(string stored)
    {
        if (stored.StartsWith(Fallback, StringComparison.Ordinal)) return protection.CreateProtector(Purpose).Unprotect(stored[Fallback.Length..]);
        if (!stored.StartsWith(Aes, StringComparison.Ordinal) || _key is null) throw new CryptographicException("This was not sealed with a key this copy has.");
        byte[] all;
        try
        {
            all = Convert.FromBase64String(stored[Aes.Length..]);
        }
        catch (FormatException)
        {
            throw new CryptographicException("What was stored is not in the expected form.");
        }
        if (all.Length < NonceBytes + TagBytes) throw new CryptographicException("What was stored is too short.");
        var plain = new byte[all.Length - NonceBytes - TagBytes];
        using var aes = new AesGcm(_key, TagBytes);
        aes.Decrypt(all.AsSpan(0, NonceBytes), all.AsSpan(NonceBytes + TagBytes), all.AsSpan(NonceBytes, TagBytes), plain);
        return Encoding.UTF8.GetString(plain);
    }
}
