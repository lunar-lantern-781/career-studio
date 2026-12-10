using System.Security.Cryptography;
using CareerStudio.Modules.Inbox.BusinessObjects;
using CareerStudio.Modules.Inbox.Managers;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.Extensions.Options;

namespace CareerStudio.UnitTests.Inbox;

public class TokenVaultTests
{
    private static TokenVault Vault(string key) => new(Options.Create(new MailOptions { TokenKey = key }), new EphemeralDataProtectionProvider());
    private const string Key = "a-long-secret-kept-outside-the-database-01";

    [Fact]
    public void What_is_sealed_with_the_key_opens_again_and_never_looks_the_same_twice()
    {
        var vault = Vault(Key);
        Assert.True(vault.HasOwnKey);
        var one = vault.Seal("1//refresh-token-from-google");
        var two = vault.Seal("1//refresh-token-from-google");
        Assert.StartsWith("v1.", one);
        Assert.NotEqual(one, two); // a fresh nonce each time
        Assert.DoesNotContain("refresh-token", one);
        Assert.Equal("1//refresh-token-from-google", vault.Open(one));
        Assert.Equal("1//refresh-token-from-google", Vault(Key).Open(two)); // another copy of the app with the same key
        Assert.Equal("", vault.Open(vault.Seal("")));
    }

    [Fact]
    public void Another_key_a_changed_value_or_nonsense_opens_nothing()
    {
        var sealedValue = Vault(Key).Seal("secret");
        Assert.ThrowsAny<CryptographicException>(() => Vault("a-different-secret-of-the-same-length-002").Open(sealedValue));
        // One character changed: refused, not opened as something else.
        // (Each byte in turn, so that the nonce, the check value and the sealed text are all covered.)
        var bytes = Convert.FromBase64String(sealedValue[3..]);
        for (var i = 0; i < bytes.Length; i++)
        {
            var copy = (byte[])bytes.Clone();
            copy[i] ^= 0x01;
            Assert.ThrowsAny<CryptographicException>(() => Vault(Key).Open("v1." + Convert.ToBase64String(copy)));
        }
        foreach (var nonsense in new[] { "", "v1.", "v1.not base64!", "v1.AAAA", "plain text", "dp.not-a-protected-value" })
            Assert.ThrowsAny<CryptographicException>(() => Vault(Key).Open(nonsense));
    }

    [Theory]
    [InlineData("")]
    [InlineData("not-configured")]
    [InlineData("too-short")]
    public void Without_a_key_of_its_own_the_applications_ordinary_keys_are_used_and_say_so(string key)
    {
        var protection = new EphemeralDataProtectionProvider();
        var vault = new TokenVault(Options.Create(new MailOptions { TokenKey = key }), protection);
        Assert.False(vault.HasOwnKey);
        var sealedValue = vault.Seal("secret");
        Assert.StartsWith("dp.", sealedValue);
        Assert.DoesNotContain("secret", sealedValue);
        Assert.Equal("secret", vault.Open(sealedValue));
        // What was sealed with a key of its own cannot be opened by a copy that has none.
        Assert.ThrowsAny<CryptographicException>(() => vault.Open(Vault(Key).Seal("secret")));
        // A copy that has its own key still opens what was sealed before it had one.
        Assert.Equal("secret", new TokenVault(Options.Create(new MailOptions { TokenKey = Key }), protection).Open(sealedValue));
    }

    [Fact]
    public void On_a_server_nothing_is_sealed_without_a_key_of_its_own()
    {
        var protection = new EphemeralDataProtectionProvider();
        // A developer's machine may use the ordinary keys; a server must not, and says so before sealing anything.
        Assert.True(new TokenVault(Options.Create(new MailOptions()), protection).CanSeal);
        foreach (var missing in new[] { "", "not-configured", "too-short" })
        {
            var vault = new TokenVault(Options.Create(new MailOptions { TokenKey = missing, RequireTokenKey = true }), protection);
            Assert.False(vault.CanSeal);
            Assert.Throws<System.Security.Cryptography.CryptographicException>(() => vault.Seal("secret"));
        }
        var keyed = new TokenVault(Options.Create(new MailOptions { TokenKey = new string('k', 48), RequireTokenKey = true }), protection);
        Assert.True(keyed.CanSeal);
        Assert.Equal("secret", keyed.Open(keyed.Seal("secret")));
    }
}
