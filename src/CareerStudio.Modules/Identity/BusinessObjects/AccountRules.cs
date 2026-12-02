using System.Net.Mail;

namespace CareerStudio.Modules.Identity.BusinessObjects;

/// <summary>What an email address and a password must look like before an account is made or changed.</summary>
public static class AccountRules
{
    public const int MaxEmail = 254;
    public const int MinPassword = 10;
    public const int MaxPassword = 128;

    /// <summary>
    /// Passwords people reach for first. Length is the main rule (it does more than forcing symbols), and this
    /// short list stops the handful of long-enough passwords that every attacker tries.
    /// </summary>
    private static readonly HashSet<string> Common = new(StringComparer.OrdinalIgnoreCase)
    {
        "1234567890", "12345678910", "0123456789", "0987654321", "1111111111", "0000000000", "1q2w3e4r5t", "1qaz2wsx3edc",
        "qwertyuiop", "qwerty12345", "qwerty123456", "asdfghjkl;", "password12", "password123", "password1234", "passwordpassword",
        "iloveyou123", "letmein1234", "welcome123", "welcome1234", "administrator", "changeme123", "careerstudio", "career studio",
    };

    /// <summary>Addresses are compared without regard to case or surrounding spaces.</summary>
    public static string NormalizeEmail(string? email) => (email ?? "").Trim().ToLowerInvariant();

    public static string? EmailProblem(string email)
    {
        if (email.Length == 0) return "Enter your email address.";
        if (email.Length > MaxEmail) return $"The email address can be at most {MaxEmail} characters.";
        var at = email.LastIndexOf('@');
        var valid = at > 0 && email.IndexOf('.', at) > at + 1 && !email.EndsWith('.') && !email.Any(char.IsWhiteSpace)
            && MailAddress.TryCreate(email, out var parsed) && parsed.Address == email;
        return valid ? null : "Enter an email address like name@example.com.";
    }

    public static string? PasswordProblem(string? password, string email)
    {
        password ??= "";
        if (password.Length < MinPassword) return $"Use at least {MinPassword} characters.";
        if (password.Length > MaxPassword) return $"Use at most {MaxPassword} characters.";
        if (password.Distinct().Count() < 4) return "Use a password with more variety.";
        var name = email.Split('@')[0];
        if (Common.Contains(password) || password.Equals(email, StringComparison.OrdinalIgnoreCase)
            || (name.Length >= 4 && password.Equals(name, StringComparison.OrdinalIgnoreCase)))
            return "That password is too easy to guess. Choose another.";
        return null;
    }
}
