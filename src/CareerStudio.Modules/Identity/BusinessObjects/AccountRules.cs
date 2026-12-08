using System.Net.Mail;

namespace CareerStudio.Modules.Identity.BusinessObjects;

/// <summary>What an email address and a password must look like before an account is made or changed.</summary>
public static class AccountRules
{
    public const int MaxEmail = 254;
    public const int MinPassword = 8;
    public const int MaxPassword = 128;

    /// <summary>
    /// Passwords people reach for first. They meet the rules (length, an uppercase letter, a number, a special
    /// character) and are still the first ones every attacker tries. Compared without regard to case.
    /// </summary>
    private static readonly HashSet<string> Common = new(StringComparer.OrdinalIgnoreCase)
    {
        "1234567890", "12345678910", "0123456789", "0987654321", "1111111111", "0000000000", "1q2w3e4r5t", "1qaz2wsx3edc",
        "qwertyuiop", "qwerty12345", "qwerty123456", "asdfghjkl;", "password12", "password123", "password1234", "passwordpassword",
        "iloveyou123", "letmein1234", "welcome123", "welcome1234", "administrator", "changeme123", "careerstudio", "career studio",
        "password1!", "password12!", "password123!", "password@1", "password@123", "p@ssw0rd", "p@ssword1", "p@ssw0rd!", "p@ssw0rd1", "passw0rd!",
        "welcome1!", "welcome123!", "welcome@1", "welcome@123", "qwerty1!", "qwerty123!", "qwerty@123", "admin123!", "admin@123", "admin@1234",
        "abc123!@#", "abcd1234!", "abcd@1234", "test1234!", "test@1234", "letmein1!", "iloveyou1!", "changeme1!", "summer2026!", "winter2026!",
        "career@123", "careerstudio1!", "1qaz!qaz", "1qaz@wsx", "zaq1!qaz", "!qaz2wsx", "qwer1234!", "asdf1234!",
    };

    public const int MaxName = 100;
    public const int MaxLocation = 200;

    /// <summary>A first or last name: anything a person is called, but not markup, a link or a line break.</summary>
    public static string? NameProblem(string name, string what)
    {
        if (name.Length == 0) return $"Enter your {what}.";
        if (name.Length > MaxName) return $"Your {what} can be at most {MaxName} characters.";
        if (name.Any(c => char.IsControl(c) || c is '<' or '>' or '@' or '/' or '\\') || !name.Any(char.IsLetter))
            return $"Enter your {what} using letters.";
        return null;
    }

    public static string? LocationProblem(string location)
    {
        if (location.Length > MaxLocation) return $"The location can be at most {MaxLocation} characters.";
        return location.Any(c => char.IsControl(c) || c is '<' or '>') ? "Enter a place, such as Chicago, IL." : null;
    }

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
        if (!password.Any(char.IsUpper)) return "Add an uppercase letter.";
        if (!password.Any(char.IsDigit)) return "Add a number.";
        if (!password.Any(c => !char.IsLetterOrDigit(c) && !char.IsWhiteSpace(c))) return "Add a special character, such as ! or #.";
        var name = email.Split('@')[0];
        if (Common.Contains(password) || password.Equals(email, StringComparison.OrdinalIgnoreCase)
            || (name.Length >= 4 && password.Equals(name, StringComparison.OrdinalIgnoreCase)))
            return "That password is too easy to guess. Choose another.";
        return null;
    }
}
