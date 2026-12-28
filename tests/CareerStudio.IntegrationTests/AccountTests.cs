using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using CareerStudio.Modules.Shared.Persistence;
using CareerStudio.UnitTests.Profiles;
using CareerStudio.Modules.Identity.ExternalServices;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.AspNetCore.TestHost;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace CareerStudio.IntegrationTests;

/// <summary>The API with real sign-in (ADR 0023): no header shortcut, sessions are cookies.</summary>
public class AccountsFactory : ApiFactory
{
    protected override bool HeaderSignIn => false;
    protected override Dictionary<string, string?> ExtraSettings => new()
    {
        ["Auth:Mode"] = "Accounts",
        ["RateLimit:AuthPerMinute"] = "100000",
    };

    /// <summary>A browser-like client: it keeps cookies, and speaks https because the session cookie is https-only.</summary>
    public HttpClient Browser()
    {
        var client = CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost"), AllowAutoRedirect = false });
        client.DefaultRequestHeaders.Add("X-CareerStudio-Client", "web");
        return client;
    }

    public static string NewEmail() => $"{Guid.NewGuid():N}@example.test";
    public const string Password = "Correct-horse-9";

    public async Task<(HttpClient Client, string Email)> RegisteredAsync()
    {
        var client = Browser();
        var email = NewEmail();
        var response = await client.PostAsJsonAsync("/api/v1/auth/register", new { email, password = Password });
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return (client, email);
    }
}

/// <summary>Keeps the emails instead of sending them.</summary>
public sealed class FakeEmailSender : IEmailSender
{
    public bool IsConfigured => true;
    public bool Fail { get; set; }
    /// <summary>The send throws, with the address in its text, as a broken service might.</summary>
    public bool Throw { get; set; }
    public TimeSpan Delay { get; set; }
    public List<EmailMessage> Sent { get; } = [];

    public async Task<bool> SendAsync(EmailMessage message, CancellationToken ct)
    {
        if (Delay > TimeSpan.Zero) await Task.Delay(Delay, ct);
        if (Throw) throw new InvalidOperationException($"The service refused {message.To}.");
        if (Fail) return false;
        lock (Sent) Sent.Add(message);
        return true;
    }

    public EmailMessage LatestTo(string address)
    {
        lock (Sent) return Sent.Last(m => m.To == address);
    }

    public int CountTo(string address)
    {
        lock (Sent) return Sent.Count(m => m.To == address);
    }

    /// <summary>The secret in the link of the latest email to an address.</summary>
    public string TokenFor(string address) => LatestTo(address).TextBody.Split("#token=")[1].Split('\n')[0].Trim();
}

/// <summary>The email queue with the sending done at once, in the request, so a test can read what was sent. The real one has its own tests.</summary>
public sealed class InlineEmailQueue(IEmailSender sender, IServiceProvider services) : IEmailQueue
{
    public bool TryEnqueue(EmailMessage message)
    {
        sender.SendAsync(message, CancellationToken.None).GetAwaiter().GetResult();
        return true;
    }

    public bool TryEnqueueWork(Func<IServiceProvider, CancellationToken, Task> work)
    {
        using var scope = services.CreateScope();
        work(scope.ServiceProvider, CancellationToken.None).GetAwaiter().GetResult();
        return true;
    }
}

/// <summary>Accounts with an email service: addresses must be confirmed, passwords can be reset, AI is on.</summary>
public class EmailAccountsFactory : AccountsFactory
{
    public FakeEmailSender Email { get; } = new();
    public FakeAgentModel Model { get; } = new();

    protected override Dictionary<string, string?> ExtraSettings => new()
    {
        ["Auth:Mode"] = "Accounts",
        ["RateLimit:AuthPerMinute"] = "100000",
        ["Email:PublicUrl"] = "https://careerstudio.example",
        ["Auth:OwnerEmail"] = OwnerEmail,
        // These tests are about accounts made with a password and confirmed afterwards, as accounts were before the
        // emailed link. With email set up that way in is closed unless asked for (see The_way_in_that_asks_for_no_proof...).
        ["Auth:PasswordRegistration"] = "true",
        ["DataProtection:Database"] = "true",
    };

    public const string OwnerEmail = "owner@example.test";

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services =>
        {
            services.AddSingleton<IEmailSender>(Email);
            services.AddSingleton<IEmailQueue>(sp => new InlineEmailQueue(Email, sp));
            services.AddSingleton<CareerStudio.Modules.Ai.ExternalServices.IAgentModel>(Model);
            services.AddSingleton<CareerStudio.Modules.Jobs.ExternalServices.IJobSearchProvider>(Jobs);
            services.AddSingleton<CareerStudio.Modules.Learning.ExternalServices.ICodeRunner>(Runner);
        });
    }

    public FakeJobSearch Jobs { get; } = new();
    public FakeCodeRunner Runner { get; } = new();

    /// <summary>Lets the next email to this account go out at once, as if a minute had passed.</summary>
    public Task AMinuteLaterAsync(string email) => WithDbAsync(async db =>
    {
        var user = await db.Users.SingleAsync(u => u.Email == email);
        foreach (var token in await db.Set<CareerStudio.Modules.Identity.DataObjects.AccountToken>().Where(t => t.UserId == user.Id).ToListAsync())
            token.CreatedAt = token.CreatedAt.AddMinutes(-2);
        return await db.SaveChangesAsync();
    });
}

/// <summary>A clock the test can move forward.</summary>
public sealed class MovableClock : TimeProvider
{
    public TimeSpan Ahead { get; set; }
    public override DateTimeOffset GetUtcNow() => DateTimeOffset.UtcNow + Ahead;
}

public sealed class ClockAccountsFactory : AccountsFactory
{
    public MovableClock Clock { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services => services.AddSingleton<TimeProvider>(Clock));
    }
}

public class SessionAgeTests(ClockAccountsFactory factory) : IClassFixture<ClockAccountsFactory>
{
    [Fact]
    public async Task A_session_in_steady_use_still_ends_after_thirty_days()
    {
        factory.Clock.Ahead = TimeSpan.Zero;
        var (client, email) = await factory.RegisteredAsync();
        try
        {
            // Used every ten days, the session never goes fourteen days idle, so being unused is not what ends it.
            foreach (var day in new[] { 10, 20, 29 })
            {
                factory.Clock.Ahead = TimeSpan.FromDays(day);
                Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/resumes")).StatusCode);
            }
            factory.Clock.Ahead = TimeSpan.FromDays(31);
            await (await client.GetAsync("/api/v1/resumes")).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");

            // Signing in again starts a new one.
            Assert.Equal(HttpStatusCode.OK, (await client.PostAsJsonAsync("/api/v1/auth/sign-in", new { email, password = AccountsFactory.Password })).StatusCode);
            Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/resumes")).StatusCode);
        }
        finally { factory.Clock.Ahead = TimeSpan.Zero; }
    }
}

/// <summary>As hosted: email can be sent, and nothing else is set.</summary>
public sealed class HostedAccountsFactory : AccountsFactory
{
    public FakeEmailSender Email { get; } = new();

    protected override Dictionary<string, string?> ExtraSettings => new()
    {
        ["Auth:Mode"] = "Accounts",
        ["RateLimit:AuthPerMinute"] = "100000",
        ["Email:PublicUrl"] = "https://careerstudio.example",
    };

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services =>
        {
            services.AddSingleton<IEmailSender>(Email);
            services.AddSingleton<IEmailQueue>(sp => new InlineEmailQueue(Email, sp));
        });
    }
}

public class HostedAccountTests(HostedAccountsFactory factory) : IClassFixture<HostedAccountsFactory>
{
    [Fact]
    public async Task The_way_in_that_asks_for_no_proof_of_the_address_is_closed_where_email_can_be_sent()
    {
        var client = factory.Browser();
        var email = AccountsFactory.NewEmail();

        // An address and a password alone make no account and give no session.
        var refused = await client.PostAsJsonAsync("/api/v1/auth/register", new { email, password = AccountsFactory.Password });
        await refused.AssertProblemAsync(HttpStatusCode.Forbidden, "signup_by_email");
        Assert.False((await (await client.GetAsync("/api/v1/auth/session")).ReadJsonAsync())["signedIn"]!.GetValue<bool>());
        Assert.False(await factory.WithDbAsync(db => db.Users.AnyAsync(u => u.Email == email)));

        // The emailed link is the way: it is offered, and it sends the link to the address.
        Assert.True((await (await client.GetAsync("/api/v1/auth/session")).ReadJsonAsync())["signupByEmail"]!.GetValue<bool>());
        using var form = new MultipartFormDataContent
        {
            { new StringContent("Avery"), "firstName" }, { new StringContent("Example"), "lastName" }, { new StringContent(email), "email" },
        };
        var started = await client.PostAsync("/api/v1/auth/sign-up", form);
        Assert.True(started.IsSuccessStatusCode, $"sign-up answered {(int)started.StatusCode}");
        Assert.NotNull(factory.Email.TokenFor(email));
    }
}

public class DeleteAccountTests(EmailAccountsFactory factory) : IClassFixture<EmailAccountsFactory>
{
    /// <summary>How many rows in any table are kept under this account: by a UserId column, or by its id as text.</summary>
    private Task<int> RowsKeptForAsync(Guid userId) => factory.WithDbAsync(async db =>
    {
        var connection = db.Database.GetDbConnection();
        await db.Database.OpenConnectionAsync();
        var tables = new List<(string Table, string Column)>();
        await using (var list = connection.CreateCommand())
        {
            list.CommandText = "SELECT t.name, c.name FROM sys.tables t JOIN sys.columns c ON c.object_id = t.object_id WHERE c.name IN ('UserId', 'Scope')";
            await using var reader = await list.ExecuteReaderAsync();
            while (await reader.ReadAsync()) tables.Add((reader.GetString(0), reader.GetString(1)));
        }
        Assert.Contains(tables, t => t.Table == "Resumes");
        var total = 0;
        foreach (var (table, column) in tables)
        {
            await using var count = connection.CreateCommand();
            count.CommandText = $"SELECT COUNT(*) FROM [{table}] WHERE [{column}] = @id";
            var id = count.CreateParameter();
            (id.ParameterName, id.Value) = ("@id", column == "Scope" ? userId.ToString("N") : userId);
            count.Parameters.Add(id);
            total += Convert.ToInt32(await count.ExecuteScalarAsync());
        }
        total += await db.Users.CountAsync(u => u.Id == userId);
        return total;
    });


    /// <summary>The profile's own record tables hang off the profile (not a UserId column), so they are counted here.</summary>
    internal static Task<int> ProfileRecordRowsAsync(ApiFactory factory) => factory.WithDbAsync(async db =>
        await db.ProfileExperiences.CountAsync() + await db.ProfileProjects.CountAsync() + await db.ProfileEducation.CountAsync()
        + await db.ProfileCertifications.CountAsync() + await db.ProfileExperienceSkills.CountAsync() + await db.ProfileProjectSkills.CountAsync());

    /// <summary>A job, a project in it, a degree and a certificate, with skills used: every table of the full profile (ADR 0054).</summary>
    internal static async Task AddProfileRecordsAsync(HttpClient client)
    {
        async Task Post(string path, object body)
        {
            var etag = (await client.GetAsync("/api/v1/profile")).ETagOf();
            var response = await client.SendJsonAsync(HttpMethod.Post, $"/api/v1/profile/{path}", body, etag);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        }
        await Post("experience", new { employer = "Northwind", title = "Dev", start = "2020-01", end = "2021-01", skills = new[] { "C#", "Go" } });
        var job = (await (await client.GetAsync("/api/v1/profile")).ReadJsonAsync())["experience"]![0]!["id"]!.GetValue<string>();
        await Post("projects", new { kind = "personal", title = "Tool", experienceId = job, skills = new[] { "Go", "Rust" } });
        await Post("education", new { institution = "MIT" });
        await Post("certifications", new { name = "AZ-900" });
    }

    /// <summary>Puts a job, a project and their skill links under the one profile that exists, as an older free try might have held.</summary>
    internal static Task<int> SeedProfileRecordsDirectlyAsync(ApiFactory factory) => factory.WithDbAsync(async db =>
    {
        var profile = await db.Profiles.OrderBy(p => p.CreatedAt).FirstAsync();
        var skill = new CareerStudio.Modules.Profiles.DataObjects.ProfileSkill { Id = Guid.CreateVersion7(), ProfileId = profile.Id, Name = "Go", Kind = "technology", Level = "intermediate", Source = "experience" };
        var job = new CareerStudio.Modules.Profiles.DataObjects.ProfileExperience { Id = Guid.CreateVersion7(), ProfileId = profile.Id, Employer = "A", Title = "B" };
        var project = new CareerStudio.Modules.Profiles.DataObjects.ProfileProject { Id = Guid.CreateVersion7(), ProfileId = profile.Id, Kind = "personal", Title = "P", ExperienceId = job.Id };
        db.ProfileSkills.Add(skill);
        db.ProfileExperiences.Add(job);
        db.ProfileProjects.Add(project);
        await db.SaveChangesAsync();
        db.ProfileExperienceSkills.Add(new() { ExperienceId = job.Id, ProfileSkillId = skill.Id });
        db.ProfileProjectSkills.Add(new() { ProjectId = project.Id, ProfileSkillId = skill.Id });
        return await db.SaveChangesAsync();
    });

    private async Task<Guid> IdOfAsync(string email) => await factory.WithDbAsync(db => db.Users.Where(u => u.Email == email).Select(u => u.Id).SingleAsync());

    [Fact]
    public async Task An_account_is_deleted_with_everything_kept_for_it_and_only_by_its_own_password()
    {
        var (client, email) = await factory.RegisteredAsync();
        await client.PostAsJsonAsync("/api/v1/auth/verify-email", new { token = factory.Email.TokenFor(email) });
        var (other, otherEmail) = await factory.RegisteredAsync();
        // Something of every kind: a profile with skills, a resume with a version, a job, a search and a code run counted.
        foreach (var c in new[] { client, other })
        {
            await c.SetSkillsAsync("C#", "SQL Server");
            await c.SetBaseResumeAsync();
            await c.CreatePositionAsync();
            await AddProfileRecordsAsync(c);
        }
        var recordsBefore = await ProfileRecordRowsAsync(factory);
        Assert.True(recordsBefore > 0 && recordsBefore % 2 == 0);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/job-search?keywords=Delete%20Engineer")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.SendJsonAsync(HttpMethod.Post, "/api/v1/learning/run", new { language = "csharp", code = "System.Console.WriteLine(15);" })).StatusCode);
        var (id, otherId) = (await IdOfAsync(email), await IdOfAsync(otherEmail));
        // An opened listing is kept for each of them; it goes with the account (it hangs off the user row).
        foreach (var owner in new[] { id, otherId })
            await factory.WithDbAsync(async db =>
            {
                db.Set<CareerStudio.Modules.Jobs.DataObjects.JobListingSnapshot>().Add(new() { Id = Guid.CreateVersion7(), UserId = owner, ListingId = "x-1", ListingJson = "{}", CapturedAt = DateTime.UtcNow, LastOpenedAt = DateTime.UtcNow });
                return await db.SaveChangesAsync();
            });
        var before = await RowsKeptForAsync(id);
        var otherBefore = await RowsKeptForAsync(otherId);
        Assert.True(before >= 6, $"only {before} rows were made for the account");

        // Not without the password, and not with a wrong one: nothing is touched.
        await (await client.PostAsJsonAsync("/api/v1/auth/delete-account", new { password = "" })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        await (await client.PostAsJsonAsync("/api/v1/auth/delete-account", new { password = "Wrong-horse-9" })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        Assert.Equal(before, await RowsKeptForAsync(id));
        // And not without signing in.
        await (await factory.Browser().PostAsJsonAsync("/api/v1/auth/delete-account", new { password = AccountsFactory.Password })).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");

        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsJsonAsync("/api/v1/auth/delete-account", new { password = AccountsFactory.Password })).StatusCode);

        // Nothing is left under the account, the session is over, and the address can no longer sign in.
        Assert.Equal(0, await RowsKeptForAsync(id));
        // The profile's jobs, projects, schooling and skill usage went too (they do not cascade by themselves), and only theirs.
        Assert.Equal(recordsBefore / 2, await ProfileRecordRowsAsync(factory));
        Assert.False((await (await client.GetAsync("/api/v1/auth/session")).ReadJsonAsync())["signedIn"]!.GetValue<bool>());
        Assert.Equal(HttpStatusCode.Unauthorized, (await client.GetAsync("/api/v1/profile")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await factory.Browser().PostAsJsonAsync("/api/v1/auth/sign-in", new { email, password = AccountsFactory.Password })).StatusCode);
        // Nobody else's work is touched.
        Assert.Equal(otherBefore, await RowsKeptForAsync(otherId));
        Assert.Equal(HttpStatusCode.OK, (await other.GetAsync("/api/v1/profile")).StatusCode);
        // The address is free again.
        Assert.Equal(HttpStatusCode.OK, (await factory.Browser().PostAsJsonAsync("/api/v1/auth/register", new { email, password = AccountsFactory.Password })).StatusCode);
    }
}

public class UnconfirmedAccountTests(EmailAccountsFactory factory) : IClassFixture<EmailAccountsFactory>
{
    [Fact]
    public async Task An_address_nobody_has_confirmed_cannot_spend_the_paid_searches_or_code_runs()
    {
        var (client, email) = await factory.RegisteredAsync();
        var (searches, runs) = (factory.Jobs.Count, factory.Runner.Asked.Count);

        await (await client.GetAsync("/api/v1/job-search?keywords=Backend%20Engineer")).AssertProblemAsync(HttpStatusCode.Forbidden, "email_unconfirmed");
        await (await client.SendJsonAsync(HttpMethod.Post, "/api/v1/learning/run", new { language = "csharp", code = "System.Console.WriteLine(15);" }))
            .AssertProblemAsync(HttpStatusCode.Forbidden, "email_unconfirmed");
        Assert.Equal((searches, runs), (factory.Jobs.Count, factory.Runner.Asked.Count));

        // Confirmed, the same account may.
        await client.PostAsJsonAsync("/api/v1/auth/verify-email", new { token = factory.Email.TokenFor(email) });
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/job-search?keywords=Backend%20Engineer")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.SendJsonAsync(HttpMethod.Post, "/api/v1/learning/run", new { language = "csharp", code = "System.Console.WriteLine(15);" })).StatusCode);
        Assert.Equal((searches + 1, runs + 1), (factory.Jobs.Count, factory.Runner.Asked.Count));
    }
}

public sealed class ClosedAccountsFactory : AccountsFactory
{
    protected override Dictionary<string, string?> ExtraSettings => new()
    {
        ["Auth:Mode"] = "Accounts",
        ["Auth:RegistrationOpen"] = "false",
        ["RateLimit:AuthPerMinute"] = "3",
    };
}

public sealed class TakeoverAccountsFactory : AccountsFactory
{
    protected override Dictionary<string, string?> ExtraSettings => new()
    {
        ["Auth:Mode"] = "Accounts",
        ["Auth:FirstAccountTakesLocalData"] = "true",
        ["RateLimit:AuthPerMinute"] = "100000",
    };
}

public class AccountTests(AccountsFactory factory) : IClassFixture<AccountsFactory>
{
    private static Task<HttpResponseMessage> SignInAsync(HttpClient client, string email, string password) =>
        client.PostAsJsonAsync("/api/v1/auth/sign-in", new { email, password });

    [Fact]
    public async Task A_visitor_is_not_signed_in_and_cannot_read_anything()
    {
        var visitor = factory.Browser();

        var session = await (await visitor.GetAsync("/api/v1/auth/session")).ReadJsonAsync();
        Assert.Equal("accounts", session["mode"]!.GetValue<string>());
        Assert.False(session["signedIn"]!.GetValue<bool>());
        Assert.True(session["registrationOpen"]!.GetValue<bool>());

        await (await visitor.GetAsync("/api/v1/resumes")).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
        await (await visitor.GetAsync("/api/v1/profile")).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
        await (await visitor.PostAsJsonAsync("/api/v1/auth/password", new { currentPassword = "a", newPassword = "b" }))
            .AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
    }

    [Fact]
    public async Task Registering_signs_in_with_a_cookie_scripts_cannot_read()
    {
        var client = factory.Browser();
        var email = AccountsFactory.NewEmail();

        var response = await client.PostAsJsonAsync("/api/v1/auth/register", new { email = $"  {email.ToUpperInvariant()} ", password = AccountsFactory.Password });

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        var cookie = Assert.Single(response.Headers.GetValues("Set-Cookie"), c => c.StartsWith("cs_session="));
        Assert.Contains("httponly", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("secure", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Contains("samesite=lax", cookie, StringComparison.OrdinalIgnoreCase);

        var session = await (await client.GetAsync("/api/v1/auth/session")).ReadJsonAsync();
        Assert.True(session["signedIn"]!.GetValue<bool>());
        Assert.Equal(email, session["email"]!.GetValue<string>());
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/resumes")).StatusCode);

        // The password is kept only as a hash.
        var stored = await factory.WithDbAsync(db => db.Users.AsNoTracking().SingleAsync(u => u.Email == email));
        Assert.NotNull(stored.PasswordHash);
        Assert.DoesNotContain(AccountsFactory.Password, stored.PasswordHash);
    }

    [Fact]
    public async Task Each_account_sees_only_its_own_work()
    {
        var (mine, _) = await factory.RegisteredAsync();
        var (theirs, _) = await factory.RegisteredAsync();
        var (resume, _) = await mine.CreateResumeAsync("Mine alone");

        await (await theirs.GetAsync($"/api/v1/resumes/{resume["id"]}")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        Assert.Equal(0, (await (await theirs.GetAsync("/api/v1/resumes")).ReadJsonAsync())["total"]!.GetValue<int>());
        Assert.Equal(1, (await (await mine.GetAsync("/api/v1/resumes")).ReadJsonAsync())["total"]!.GetValue<int>());
    }

    [Theory]
    [InlineData("not-an-email", "Correct-horse-9", "email")]
    [InlineData("", "Correct-horse-9", "email")]
    [InlineData("someone@example.test", "short", "password")]
    [InlineData("someone@example.test", "Password123!", "password")]
    [InlineData("someone@example.test", "nouppercase-9", "password")]
    [InlineData("someone@example.test", "NoNumber-here", "password")]
    [InlineData("someone@example.test", "NoSpecial99", "password")]
    public async Task Registration_explains_what_is_wrong(string email, string password, string field)
    {
        var response = await factory.Browser().PostAsJsonAsync("/api/v1/auth/register", new { email, password });

        await response.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        Assert.NotNull((await response.ReadJsonAsync())["errors"]![field]);
    }

    [Fact]
    public async Task An_email_address_can_have_one_account()
    {
        var (_, email) = await factory.RegisteredAsync();

        var again = await factory.Browser().PostAsJsonAsync("/api/v1/auth/register", new { email = email.ToUpperInvariant(), password = AccountsFactory.Password });

        await again.AssertProblemAsync(HttpStatusCode.Conflict, "email_taken");
    }

    [Fact]
    public async Task Signing_in_needs_the_right_password_and_does_not_say_which_part_was_wrong()
    {
        var (_, email) = await factory.RegisteredAsync();
        var client = factory.Browser();

        var wrong = await SignInAsync(client, email, "not the password");
        var unknown = await SignInAsync(client, AccountsFactory.NewEmail(), AccountsFactory.Password);

        await wrong.AssertProblemAsync(HttpStatusCode.Unauthorized, "invalid_credentials");
        await unknown.AssertProblemAsync(HttpStatusCode.Unauthorized, "invalid_credentials");
        Assert.Equal((await wrong.ReadJsonAsync())["detail"]!.GetValue<string>(), (await unknown.ReadJsonAsync())["detail"]!.GetValue<string>());
        await (await client.GetAsync("/api/v1/resumes")).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");

        Assert.Equal(HttpStatusCode.OK, (await SignInAsync(client, email, AccountsFactory.Password)).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await client.GetAsync("/api/v1/resumes")).StatusCode);
    }

    [Fact]
    public async Task Repeated_wrong_passwords_lock_the_account_for_a_while()
    {
        var (_, email) = await factory.RegisteredAsync();
        var client = factory.Browser();

        for (var i = 0; i < 5; i++)
            await (await SignInAsync(client, email, "wrong guess " + i)).AssertProblemAsync(HttpStatusCode.Unauthorized, "invalid_credentials");

        // Even the right password is refused while the lock holds, and in the same words as a wrong one: a different
        // answer would tell a stranger that the address has an account and that this guess was right.
        var whileLocked = await SignInAsync(client, email, AccountsFactory.Password);
        var unknown = await SignInAsync(client, AccountsFactory.NewEmail(), AccountsFactory.Password);
        Assert.Equal(((int)HttpStatusCode.Unauthorized, "invalid_credentials"), ((int)whileLocked.StatusCode, (await whileLocked.ReadJsonAsync())["code"]!.GetValue<string>()));
        Assert.Equal((await (await SignInAsync(client, email, "another wrong guess")).ReadJsonAsync())["detail"]!.GetValue<string>(),
            (await unknown.ReadJsonAsync())["detail"]!.GetValue<string>());
        // The words say what may have happened, without saying that it did.
        Assert.Contains("sign-in is paused for 15 minutes", (await (await SignInAsync(client, email, AccountsFactory.Password)).ReadJsonAsync())["detail"]!.GetValue<string>());

        await factory.WithDbAsync(async db =>
        {
            var user = await db.Users.SingleAsync(u => u.Email == email);
            Assert.NotNull(user.LockedUntil);
            user.LockedUntil = DateTime.UtcNow.AddMinutes(-1);
            return await db.SaveChangesAsync();
        });
        Assert.Equal(HttpStatusCode.OK, (await SignInAsync(client, email, AccountsFactory.Password)).StatusCode);
    }

    [Fact]
    public async Task Signing_out_ends_the_session()
    {
        var (client, _) = await factory.RegisteredAsync();

        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync("/api/v1/auth/sign-out", null)).StatusCode);

        await (await client.GetAsync("/api/v1/resumes")).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
        Assert.False((await (await client.GetAsync("/api/v1/auth/session")).ReadJsonAsync())["signedIn"]!.GetValue<bool>());
    }

    [Fact]
    public async Task Signing_out_ends_that_session_on_the_server_so_a_copy_of_its_cookie_stops_working_too()
    {
        var (_, email) = await factory.RegisteredAsync();
        // A client that keeps no cookies of its own: what it sends is exactly the cookie text it is given.
        var raw = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost"), AllowAutoRedirect = false, HandleCookies = false });
        raw.DefaultRequestHeaders.Add("X-CareerStudio-Client", "web");
        async Task<string> SignInForCookieAsync()
        {
            var signedIn = await raw.PostAsJsonAsync("/api/v1/auth/sign-in", new { email, password = AccountsFactory.Password });
            Assert.Equal(HttpStatusCode.OK, signedIn.StatusCode);
            return signedIn.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith("cs_session=", StringComparison.Ordinal)).Split(';')[0];
        }
        async Task<HttpStatusCode> WithAsync(string cookie, HttpMethod method, string url)
        {
            var request = new HttpRequestMessage(method, url);
            request.Headers.Add("Cookie", cookie);
            return (await raw.SendAsync(request)).StatusCode;
        }

        var laptop = await SignInForCookieAsync();
        var phone = await SignInForCookieAsync();
        Assert.Equal(HttpStatusCode.OK, await WithAsync(laptop, HttpMethod.Get, "/api/v1/resumes"));

        // Signing out on the laptop. Someone holding a copy of the laptop's cookie is refused from then on.
        Assert.Equal(HttpStatusCode.NoContent, await WithAsync(laptop, HttpMethod.Post, "/api/v1/auth/sign-out"));
        Assert.Equal(HttpStatusCode.Unauthorized, await WithAsync(laptop, HttpMethod.Get, "/api/v1/resumes"));
        // The phone was not signed out and carries on.
        Assert.Equal(HttpStatusCode.OK, await WithAsync(phone, HttpMethod.Get, "/api/v1/resumes"));
        // Signing out twice, or with nothing to sign out of, is not an error.
        Assert.Equal(HttpStatusCode.NoContent, await WithAsync(laptop, HttpMethod.Post, "/api/v1/auth/sign-out"));
        Assert.Equal(HttpStatusCode.NoContent, (await raw.PostAsync("/api/v1/auth/sign-out", null)).StatusCode);
    }

    [Fact]
    public async Task Changing_the_password_ends_every_other_session()
    {
        var (here, email) = await factory.RegisteredAsync();
        var elsewhere = factory.Browser();
        Assert.Equal(HttpStatusCode.OK, (await SignInAsync(elsewhere, email, AccountsFactory.Password)).StatusCode);
        const string next = "Different-pass-7";

        var wrongCurrent = await here.PostAsJsonAsync("/api/v1/auth/password", new { currentPassword = "nope nope nope", newPassword = next });
        await wrongCurrent.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        Assert.NotNull((await wrongCurrent.ReadJsonAsync())["errors"]!["currentPassword"]);
        var weak = await here.PostAsJsonAsync("/api/v1/auth/password", new { currentPassword = AccountsFactory.Password, newPassword = "short" });
        Assert.NotNull((await weak.ReadJsonAsync())["errors"]!["newPassword"]);

        var changed = await here.PostAsJsonAsync("/api/v1/auth/password", new { currentPassword = AccountsFactory.Password, newPassword = next });

        Assert.Equal(HttpStatusCode.NoContent, changed.StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await here.GetAsync("/api/v1/resumes")).StatusCode);
        await (await elsewhere.GetAsync("/api/v1/resumes")).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
        await (await SignInAsync(elsewhere, email, AccountsFactory.Password)).AssertProblemAsync(HttpStatusCode.Unauthorized, "invalid_credentials");
        Assert.Equal(HttpStatusCode.OK, (await SignInAsync(elsewhere, email, next)).StatusCode);
    }

    [Fact]
    public async Task Sign_in_from_another_site_is_refused_without_the_client_header()
    {
        var (_, email) = await factory.RegisteredAsync();
        var foreign = factory.CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost") });

        var response = await SignInAsync(foreign, email, AccountsFactory.Password);

        await response.AssertProblemAsync(HttpStatusCode.BadRequest, "csrf_header_missing");
    }

    [Fact]
    public async Task The_header_shortcut_used_by_other_tests_does_not_work_here()
    {
        var (_, email) = await factory.RegisteredAsync();
        var id = await factory.WithDbAsync(db => db.Users.Where(u => u.Email == email).Select(u => u.Id).SingleAsync());
        var forged = factory.Browser();
        forged.DefaultRequestHeaders.Add(ApiFactory.UserHeader, id.ToString());

        await (await forged.GetAsync("/api/v1/resumes")).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
    }
}

public class ClosedAccountTests(ClosedAccountsFactory factory) : IClassFixture<ClosedAccountsFactory>
{
    [Fact]
    public async Task Registration_can_be_closed_and_attempts_are_rate_limited()
    {
        var client = factory.Browser();
        Assert.False((await (await client.GetAsync("/api/v1/auth/session")).ReadJsonAsync())["registrationOpen"]!.GetValue<bool>());

        for (var i = 0; i < 3; i++)
        {
            var refused = await client.PostAsJsonAsync("/api/v1/auth/register", new { email = AccountsFactory.NewEmail(), password = AccountsFactory.Password });
            await refused.AssertProblemAsync(HttpStatusCode.Forbidden, "registration_closed");
        }

        var limited = await client.PostAsJsonAsync("/api/v1/auth/sign-in", new { email = AccountsFactory.NewEmail(), password = AccountsFactory.Password });
        await limited.AssertProblemAsync(HttpStatusCode.TooManyRequests, "rate_limited");
    }
}

public class TakeoverAccountTests(TakeoverAccountsFactory factory) : IClassFixture<TakeoverAccountsFactory>
{
    [Fact]
    public async Task The_first_account_takes_over_what_was_saved_before_sign_in_existed_and_no_later_one_does()
    {
        await using (var scope = factory.Services.CreateAsyncScope())
            await scope.ServiceProvider.GetRequiredService<DatabaseInitializer>()
                .EnsureUserAsync(DatabaseInitializer.LocalUserId, "local@careerstudio.invalid", DatabaseInitializer.LocalUserProviderId);

        var (_, first) = await factory.RegisteredAsync();
        var (_, second) = await factory.RegisteredAsync();

        var ids = await factory.WithDbAsync(db => db.Users.AsNoTracking().ToDictionaryAsync(u => u.Email, u => u.Id));
        Assert.Equal(DatabaseInitializer.LocalUserId, ids[first]);
        Assert.NotEqual(DatabaseInitializer.LocalUserId, ids[second]);
        Assert.Equal(2, ids.Count);
    }
}

public class AccountEmailTests(EmailAccountsFactory factory) : IClassFixture<EmailAccountsFactory>
{
    private const string Auth = "/api/v1/auth";

    private static async Task<bool> ConfirmNeededAsync(HttpClient client) =>
        (await (await client.GetAsync($"{Auth}/session")).ReadJsonAsync())["confirmEmail"]!.GetValue<bool>();

    [Fact]
    public async Task A_new_account_is_emailed_a_link_and_the_link_confirms_the_address_once()
    {
        var (client, email) = await factory.RegisteredAsync();

        var message = factory.Email.LatestTo(email);
        Assert.Equal("Confirm your email address for Career Studio", message.Subject);
        Assert.Contains("https://careerstudio.example/verify-email#token=", message.TextBody);
        Assert.Contains("https://careerstudio.example/verify-email#token=", message.HtmlBody);
        Assert.DoesNotContain(AccountsFactory.Password, message.TextBody + message.HtmlBody);
        Assert.True(await ConfirmNeededAsync(client));

        // Only a hash of the link's secret is kept.
        var token = factory.Email.TokenFor(email);
        var kept = await factory.WithDbAsync(db => db.Set<CareerStudio.Modules.Identity.DataObjects.AccountToken>().AsNoTracking().Select(t => t.TokenHash).ToListAsync());
        Assert.DoesNotContain(token, kept);

        // The link works from any browser, signed in or not, and only once.
        var elsewhere = factory.Browser();
        await (await elsewhere.PostAsJsonAsync($"{Auth}/verify-email", new { token = token + "x" })).AssertProblemAsync(HttpStatusCode.BadRequest, "invalid_token");
        Assert.Equal(HttpStatusCode.NoContent, (await elsewhere.PostAsJsonAsync($"{Auth}/verify-email", new { token })).StatusCode);
        Assert.False(await ConfirmNeededAsync(client));
        await (await elsewhere.PostAsJsonAsync($"{Auth}/verify-email", new { token })).AssertProblemAsync(HttpStatusCode.BadRequest, "invalid_token");
    }

    [Fact]
    public async Task The_link_can_be_sent_again_but_not_over_and_over_and_an_expired_one_is_refused()
    {
        var (client, email) = await factory.RegisteredAsync();
        var first = factory.Email.TokenFor(email);

        await (await client.PostAsync($"{Auth}/verify-email/resend", null)).AssertProblemAsync(HttpStatusCode.TooManyRequests, "email_recently_sent");
        Assert.Equal(1, factory.Email.CountTo(email));

        await factory.AMinuteLaterAsync(email);
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync($"{Auth}/verify-email/resend", null)).StatusCode);
        Assert.Equal(2, factory.Email.CountTo(email));
        var second = factory.Email.TokenFor(email);

        // The earlier link stopped working when the new one was made; an expired one is refused too.
        await (await client.PostAsJsonAsync($"{Auth}/verify-email", new { token = first })).AssertProblemAsync(HttpStatusCode.BadRequest, "invalid_token");
        await factory.WithDbAsync(async db =>
        {
            foreach (var t in await db.Set<CareerStudio.Modules.Identity.DataObjects.AccountToken>().ToListAsync()) t.ExpiresAt = DateTime.UtcNow.AddMinutes(-1);
            return await db.SaveChangesAsync();
        });
        await (await client.PostAsJsonAsync($"{Auth}/verify-email", new { token = second })).AssertProblemAsync(HttpStatusCode.BadRequest, "invalid_token");
        Assert.True(await ConfirmNeededAsync(client));

        await (await factory.Browser().PostAsync($"{Auth}/verify-email/resend", null)).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
    }

    [Fact]
    public async Task AI_features_wait_until_the_address_is_confirmed()
    {
        var (client, email) = await factory.RegisteredAsync();
        factory.Model.Fail = false;
        factory.Model.Answer = """{"subject":"Re: Backend role","body":"Hi,\n\nThank you. My resume is attached."}""";
        await client.SetBaseResumeAsync();
        var id = (await client.CreatePositionAsync())["id"]!.GetValue<string>();
        var url = $"{PositionHelpers.Url}/{id}/reply";

        var before = await (await client.PostAsJsonAsync(url, new { recruiterEmail = "" })).ReadJsonAsync();
        Assert.Equal("basic", before["method"]!.GetValue<string>());
        Assert.Contains(before["warnings"]!.AsArray(), w => w!.GetValue<string>().StartsWith("Confirm your email address to use the AI features"));

        await client.PostAsJsonAsync($"{Auth}/verify-email", new { token = factory.Email.TokenFor(email) });

        var after = await (await client.PostAsJsonAsync(url, new { recruiterEmail = "" })).ReadJsonAsync();
        Assert.Equal("ai", after["method"]!.GetValue<string>());
    }

    [Fact]
    public async Task A_forgotten_password_is_replaced_from_an_emailed_link_and_every_session_ends()
    {
        var (signedIn, email) = await factory.RegisteredAsync();
        var visitor = factory.Browser();
        const string next = "Brand-new-pass-5";

        Assert.Equal(HttpStatusCode.NoContent, (await visitor.PostAsJsonAsync($"{Auth}/forgot-password", new { email = email.ToUpperInvariant() })).StatusCode);
        var message = factory.Email.LatestTo(email);
        Assert.Equal("Set a new Career Studio password", message.Subject);
        Assert.Contains("https://careerstudio.example/reset-password#token=", message.TextBody);
        var token = factory.Email.TokenFor(email);

        var weak = await visitor.PostAsJsonAsync($"{Auth}/reset-password", new { token, password = "short" });
        await weak.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        Assert.NotNull((await weak.ReadJsonAsync())["errors"]!["password"]);
        await (await visitor.PostAsJsonAsync($"{Auth}/reset-password", new { token = "not-a-token", password = next })).AssertProblemAsync(HttpStatusCode.BadRequest, "invalid_token");

        Assert.Equal(HttpStatusCode.NoContent, (await visitor.PostAsJsonAsync($"{Auth}/reset-password", new { token, password = next })).StatusCode);

        // The session that was open is over, the old password is gone, the link is spent, the new password works.
        await (await signedIn.GetAsync("/api/v1/resumes")).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
        await (await visitor.PostAsJsonAsync($"{Auth}/sign-in", new { email, password = AccountsFactory.Password })).AssertProblemAsync(HttpStatusCode.Unauthorized, "invalid_credentials");
        await (await visitor.PostAsJsonAsync($"{Auth}/reset-password", new { token, password = "Yet-another-3" })).AssertProblemAsync(HttpStatusCode.BadRequest, "invalid_token");
        Assert.Equal(HttpStatusCode.OK, (await visitor.PostAsJsonAsync($"{Auth}/sign-in", new { email, password = next })).StatusCode);
        // The link reached the inbox, so the address counts as confirmed.
        Assert.False(await ConfirmNeededAsync(visitor));
    }

    [Fact]
    public async Task Asking_for_a_reset_says_the_same_for_an_unknown_address_and_sends_nothing()
    {
        var visitor = factory.Browser();
        var unknown = AccountsFactory.NewEmail();

        Assert.Equal(HttpStatusCode.NoContent, (await visitor.PostAsJsonAsync($"{Auth}/forgot-password", new { email = unknown })).StatusCode);
        Assert.Equal(0, factory.Email.CountTo(unknown));

        var bad = await visitor.PostAsJsonAsync($"{Auth}/forgot-password", new { email = "not an email" });
        await bad.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");

        // Asked twice in a minute: one email, and still the same answer.
        var (_, email) = await factory.RegisteredAsync();
        await visitor.PostAsJsonAsync($"{Auth}/forgot-password", new { email });
        Assert.Equal(HttpStatusCode.NoContent, (await visitor.PostAsJsonAsync($"{Auth}/forgot-password", new { email })).StatusCode);
        Assert.Equal(1, factory.Email.Sent.Count(m => m.To == email && m.Subject.StartsWith("Set a new")));
    }

    [Fact]
    public async Task A_reset_link_unlocks_an_account_locked_by_wrong_passwords()
    {
        var (_, email) = await factory.RegisteredAsync();
        var visitor = factory.Browser();
        for (var i = 0; i < 5; i++) await visitor.PostAsJsonAsync($"{Auth}/sign-in", new { email, password = "wrong guess " + i });
        await (await visitor.PostAsJsonAsync($"{Auth}/sign-in", new { email, password = AccountsFactory.Password })).AssertProblemAsync(HttpStatusCode.Unauthorized, "invalid_credentials");

        await visitor.PostAsJsonAsync($"{Auth}/forgot-password", new { email });
        await visitor.PostAsJsonAsync($"{Auth}/reset-password", new { token = factory.Email.TokenFor(email), password = "Unlocked-new-1" });

        Assert.Equal(HttpStatusCode.OK, (await visitor.PostAsJsonAsync($"{Auth}/sign-in", new { email, password = "Unlocked-new-1" })).StatusCode);
    }
}

public class OwnerTests(EmailAccountsFactory factory) : IClassFixture<EmailAccountsFactory>
{
    private static async Task<bool> IsOwnerAsync(HttpClient client) =>
        (await (await client.GetAsync("/api/v1/auth/session")).ReadJsonAsync())["owner"]!.GetValue<bool>();

    [Fact]
    public async Task App_wide_AI_figures_are_for_the_owners_confirmed_account_only()
    {
        var (other, _) = await factory.RegisteredAsync();
        Assert.False(await IsOwnerAsync(other));
        await (await other.GetAsync("/api/v1/ai-usage")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        // The registry of job boards and the reading of them are the owner's too: to anyone else they are not there.
        await (await other.GetAsync("/api/v1/job-inventory")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        await (await other.PostAsync("/api/v1/job-inventory/seed", null)).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        await (await other.PostAsJsonAsync("/api/v1/job-inventory/run", new { })).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        await (await other.PutAsJsonAsync("/api/v1/job-inventory/employers", new { enabled = true })).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");

        // Registering with the owner's address is not enough: the address has to be confirmed.
        var owner = factory.Browser();
        await owner.PostAsJsonAsync("/api/v1/auth/register", new { email = EmailAccountsFactory.OwnerEmail, password = AccountsFactory.Password });
        Assert.False(await IsOwnerAsync(owner));
        await (await owner.GetAsync("/api/v1/ai-usage")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");

        await owner.PostAsJsonAsync("/api/v1/auth/verify-email", new { token = factory.Email.TokenFor(EmailAccountsFactory.OwnerEmail) });
        Assert.True(await IsOwnerAsync(owner));
        Assert.Equal(HttpStatusCode.OK, (await owner.GetAsync("/api/v1/ai-usage")).StatusCode);
    }

    [Fact]
    public async Task The_keys_that_seal_sessions_are_kept_in_the_database()
    {
        await factory.RegisteredAsync();

        Assert.NotEqual(0, await factory.WithDbAsync(db => db.Set<DataProtectionKey>().CountAsync()));
    }
}

public class AccountWithoutEmailTests(AccountsFactory factory) : IClassFixture<AccountsFactory>
{
    [Fact]
    public async Task Without_an_email_service_nothing_waits_on_confirmation_and_reset_says_it_is_unavailable()
    {
        var (client, email) = await factory.RegisteredAsync();

        Assert.False((await (await client.GetAsync("/api/v1/auth/session")).ReadJsonAsync())["confirmEmail"]!.GetValue<bool>());
        await (await factory.Browser().PostAsJsonAsync("/api/v1/auth/forgot-password", new { email })).AssertProblemAsync(HttpStatusCode.ServiceUnavailable, "email_unavailable");
    }
}

public class SignupByEmailTests(EmailAccountsFactory factory) : IClassFixture<EmailAccountsFactory>
{
    private const string Auth = "/api/v1/auth";

    private static MultipartFormDataContent Form(string email, string first = "Avery", string last = "Example", string? location = "Springfield, IL", byte[]? resume = null, string resumeName = "avery.docx")
    {
        var form = new MultipartFormDataContent { { new StringContent(first), "firstName" }, { new StringContent(last), "lastName" }, { new StringContent(email), "email" } };
        if (location is not null) form.Add(new StringContent(location), "location");
        if (resume is not null) form.Add(new ByteArrayContent(resume), "resume", resumeName);
        return form;
    }

    [Fact]
    public async Task An_account_is_started_with_a_name_and_finished_from_the_emailed_link_by_choosing_a_password()
    {
        var client = factory.Browser();
        var email = AccountsFactory.NewEmail();
        Assert.True((await (await client.GetAsync($"{Auth}/session")).ReadJsonAsync())["signupByEmail"]!.GetValue<bool>());

        var uploaded = ResumeFiles.SampleDocx;
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync($"{Auth}/sign-up", Form(email.ToUpperInvariant(), resume: uploaded, resumeName: "C:\\docs\\avery cv.docx"))).StatusCode);

        // Nothing can be signed in to yet, and there is no password anywhere.
        var message = factory.Email.LatestTo(email);
        Assert.Equal("Finish creating your Career Studio account", message.Subject);
        Assert.Contains("Hello Avery,", message.TextBody);
        Assert.Contains("https://careerstudio.example/complete-signup#token=", message.TextBody);
        await (await client.GetAsync("/api/v1/resumes")).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
        await (await client.PostAsJsonAsync($"{Auth}/sign-in", new { email, password = AccountsFactory.Password })).AssertProblemAsync(HttpStatusCode.Unauthorized, "invalid_credentials");
        await client.PostAsJsonAsync($"{Auth}/forgot-password", new { email });
        Assert.Equal(1, factory.Email.CountTo(email));

        // The link says who it is for, refuses a weak password without being spent, then makes the account.
        var token = factory.Email.TokenFor(email);
        var who = await (await client.PostAsJsonAsync($"{Auth}/sign-up/check", new { token })).ReadJsonAsync();
        Assert.Equal(("Avery", email), (who["firstName"]!.GetValue<string>(), who["email"]!.GetValue<string>()));
        var weak = await client.PostAsJsonAsync($"{Auth}/sign-up/complete", new { token, password = "nouppercase-9" });
        await weak.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");

        var done = await client.PostAsJsonAsync($"{Auth}/sign-up/complete", new { token, password = AccountsFactory.Password });
        Assert.Equal(HttpStatusCode.OK, done.StatusCode);
        var session = await done.ReadJsonAsync();
        Assert.True(session["signedIn"]!.GetValue<bool>());
        Assert.False(session["confirmEmail"]!.GetValue<bool>()); // opening the link confirmed the address
        Assert.Equal("avery cv.docx", session["signupResume"]!.GetValue<string>());

        // Signed in, with the name and location in the profile, and the link spent.
        var profile = await (await client.GetAsync("/api/v1/profile")).ReadJsonAsync();
        Assert.Equal("Avery Example", profile["fullName"]!.GetValue<string>());
        Assert.Equal("Springfield, IL", (await (await client.GetAsync("/api/v1/reply-details")).ReadJsonAsync())["location"]!.GetValue<string>());
        await (await factory.Browser().PostAsJsonAsync($"{Auth}/sign-up/complete", new { token, password = AccountsFactory.Password })).AssertProblemAsync(HttpStatusCode.BadRequest, "invalid_token");
        Assert.Equal(HttpStatusCode.OK, (await factory.Browser().PostAsJsonAsync($"{Auth}/sign-in", new { email, password = AccountsFactory.Password })).StatusCode);

        // The resume waits for its owner only, and is let go when read or declined.
        var file = await client.GetAsync($"{Auth}/sign-up/resume");
        Assert.Equal(uploaded, await file.Content.ReadAsByteArrayAsync());
        var (other, _) = await factory.RegisteredAsync();
        await (await other.GetAsync($"{Auth}/sign-up/resume")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        Assert.Equal(HttpStatusCode.NoContent, (await client.DeleteAsync($"{Auth}/sign-up/resume")).StatusCode);
        await (await client.GetAsync($"{Auth}/sign-up/resume")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");
        Assert.Null((await (await client.GetAsync($"{Auth}/session")).ReadJsonAsync())["signupResume"]);
    }

    [Fact]
    public async Task What_is_entered_is_checked_field_by_field()
    {
        var client = factory.Browser();

        var response = await client.PostAsync($"{Auth}/sign-up", Form("not an email", first: "", last: "<b>x</b>", location: new string('x', 201), resume: [1, 2, 3, 4], resumeName: "cv.exe"));

        await response.AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        var errors = (await response.ReadJsonAsync())["errors"]!.AsObject();
        Assert.Equal(["email", "firstName", "lastName", "location", "resume"], errors.Select(e => e.Key).Order());
        Assert.DoesNotContain(factory.Email.Sent, m => m.To == "not an email");
    }

    [Fact]
    public async Task Asking_again_keeps_what_was_first_entered_and_an_address_with_an_account_gets_the_same_answer()
    {
        var client = factory.Browser();
        var email = AccountsFactory.NewEmail();
        await client.PostAsync($"{Auth}/sign-up", Form(email, first: "Avery"));
        var firstToken = factory.Email.TokenFor(email);

        // Someone else who knows the address starts it again with a name of their own: the answer is the same, there
        // is still one account, and what the person entered stays. Only the link is sent again (the old one stops).
        await factory.AMinuteLaterAsync(email);
        Assert.Equal(HttpStatusCode.NoContent, (await factory.Browser().PostAsync($"{Auth}/sign-up", Form(email, first: "Mallory", location: null))).StatusCode);
        Assert.Equal(1, await factory.WithDbAsync(db => db.Users.CountAsync(u => u.Email == email)));
        await (await client.PostAsJsonAsync($"{Auth}/sign-up/check", new { token = firstToken })).AssertProblemAsync(HttpStatusCode.BadRequest, "invalid_token");
        var who = await (await client.PostAsJsonAsync($"{Auth}/sign-up/check", new { token = factory.Email.TokenFor(email) })).ReadJsonAsync();
        Assert.Equal("Avery", who["firstName"]!.GetValue<string>());
        Assert.Contains("Hello Avery", factory.Email.LatestTo(email).TextBody);

        // "Send it again" sends once a minute and says the same for an address nobody started with.
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsJsonAsync($"{Auth}/sign-up/resend", new { email })).StatusCode);
        Assert.Equal(2, factory.Email.CountTo(email));
        await factory.AMinuteLaterAsync(email);
        await client.PostAsJsonAsync($"{Auth}/sign-up/resend", new { email });
        Assert.Equal(3, factory.Email.CountTo(email));
        Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsJsonAsync($"{Auth}/sign-up/resend", new { email = AccountsFactory.NewEmail() })).StatusCode);

        await client.PostAsJsonAsync($"{Auth}/sign-up/complete", new { token = factory.Email.TokenFor(email), password = AccountsFactory.Password });

        // The address now has an account. Starting one with it answers exactly as for a new address, so nobody can
        // find out who has an account; the owner is told by email instead, and not over and over.
        var sent = factory.Email.CountTo(email);
        Assert.Equal(HttpStatusCode.NoContent, (await factory.Browser().PostAsync($"{Auth}/sign-up", Form(email, first: "Mallory"))).StatusCode);
        Assert.Equal(sent + 1, factory.Email.CountTo(email));
        var notice = factory.Email.LatestTo(email);
        Assert.Equal("You already have a Career Studio account", notice.Subject);
        Assert.Contains("https://careerstudio.example/signin", notice.TextBody);
        Assert.DoesNotContain("Mallory", notice.TextBody);
        Assert.DoesNotContain("#token=", notice.TextBody);
        Assert.Equal(HttpStatusCode.NoContent, (await factory.Browser().PostAsync($"{Auth}/sign-up", Form(email))).StatusCode);
        Assert.Equal(sent + 1, factory.Email.CountTo(email));
        // The account is as it was: the password it was finished with still signs in.
        Assert.Equal(HttpStatusCode.OK, (await factory.Browser().PostAsJsonAsync($"{Auth}/sign-in", new { email, password = AccountsFactory.Password })).StatusCode);
    }

    [Fact]
    public async Task An_account_that_was_started_and_never_finished_is_removed_with_what_was_entered()
    {
        var client = factory.Browser();
        var abandoned = AccountsFactory.NewEmail();
        await client.PostAsync($"{Auth}/sign-up", Form(abandoned, resume: ResumeFiles.SampleDocx));
        await factory.WithDbAsync(async db =>
        {
            (await db.Users.SingleAsync(u => u.Email == abandoned)).CreatedAt = DateTime.UtcNow.AddDays(-10);
            return await db.SaveChangesAsync();
        });

        await client.PostAsync($"{Auth}/sign-up", Form(AccountsFactory.NewEmail()));

        Assert.Equal(0, await factory.WithDbAsync(db => db.Users.CountAsync(u => u.Email == abandoned)));
        Assert.Equal(0, await factory.WithDbAsync(db => db.Set<CareerStudio.Modules.Identity.DataObjects.Signup>().CountAsync(s => s.FirstName == "Avery" && s.ResumeFile != null && !db.Users.Any(u => u.Id == s.UserId))));
    }
}

public class SignupWithoutEmailTests(AccountsFactory factory) : IClassFixture<AccountsFactory>
{
    [Fact]
    public async Task Without_an_email_service_an_account_is_made_with_a_password_straight_away()
    {
        var client = factory.Browser();
        Assert.False((await (await client.GetAsync("/api/v1/auth/session")).ReadJsonAsync())["signupByEmail"]!.GetValue<bool>());

        var form = new MultipartFormDataContent { { new StringContent("Avery"), "firstName" }, { new StringContent("Example"), "lastName" }, { new StringContent(AccountsFactory.NewEmail()), "email" } };
        await (await client.PostAsync("/api/v1/auth/sign-up", form)).AssertProblemAsync(HttpStatusCode.ServiceUnavailable, "email_unavailable");
    }
}

/// <summary>Accounts, the AI agent on, and free tries with small limits so the limits can be reached.</summary>
public sealed class GuestFactory : AiEnabledFactory
{
    protected override bool HeaderSignIn => false;
    protected override Dictionary<string, string?> ExtraSettings => new()
    {
        ["Auth:Mode"] = "Accounts",
        ["RateLimit:AuthPerMinute"] = "100000",
        ["Guests:PerAddressPerDay"] = "3",
        ["Guests:AiRunsPerGuest"] = "2",
        ["Guests:DailyAiRuns"] = "3",
    };

    public HttpClient Browser()
    {
        var client = CreateClient(new WebApplicationFactoryClientOptions { BaseAddress = new Uri("https://localhost"), AllowAutoRedirect = false });
        client.DefaultRequestHeaders.Add("X-CareerStudio-Client", "web");
        return client;
    }
}

public class GuestTests(GuestFactory factory) : IClassFixture<GuestFactory>
{
    private const string Auth = "/api/v1/auth";
    private const string Reply = """{"subject":"Re: Backend role","body":"Hi,\n\nThank you. My resume is attached."}""";

    private static async Task<JsonObject> SessionAsync(HttpClient client) => await (await client.GetAsync($"{Auth}/session")).ReadJsonAsync();
    private static async Task<string> ReplyMethodAsync(HttpClient client, string positionId) =>
        (await (await client.PostAsJsonAsync($"{PositionHelpers.Url}/{positionId}/reply", new { recruiterEmail = "" })).ReadJsonAsync())["method"]!.GetValue<string>();

    [Fact]
    public async Task A_visitor_may_try_the_app_once_without_an_account_within_small_limits()
    {
        factory.Model.Fail = false;
        factory.Model.Answer = Reply;
        var visitor = factory.Browser();
        var before = await SessionAsync(visitor);
        Assert.False(before["signedIn"]!.GetValue<bool>());
        Assert.True(before["guestsAllowed"]!.GetValue<bool>());

        // Starting a free try gives a session with no email address and nothing to confirm.
        Assert.Equal(HttpStatusCode.NoContent, (await visitor.PostAsync($"{Auth}/guest", null)).StatusCode);
        var session = await SessionAsync(visitor);
        Assert.True(session["signedIn"]!.GetValue<bool>());
        Assert.True(session["guest"]!.GetValue<bool>());
        Assert.False(session["guestUsed"]!.GetValue<bool>());
        Assert.Null(session["email"]);
        Assert.False(session["confirmEmail"]!.GetValue<bool>());
        await (await visitor.PutAsJsonAsync("/api/v1/mail/gmail/promotions", new { on = true })).AssertProblemAsync(HttpStatusCode.Forbidden, "account_required");
        // Asking again in the same browser carries on with the same try.
        Assert.Equal(HttpStatusCode.NoContent, (await visitor.PostAsync($"{Auth}/guest", null)).StatusCode);
        Assert.Equal(1, await factory.WithDbAsync(db => db.Users.CountAsync(u => u.AuthProviderId.StartsWith("guest:"))));

        // Two jobs, and so two tailored resumes; one cannot be deleted to make room for another.
        Assert.Equal(2, session["guestJobs"]!.GetValue<int>());
        await visitor.SetBaseResumeAsync();
        var job = (await visitor.CreatePositionAsync())["id"]!.GetValue<string>();
        Assert.False((await SessionAsync(visitor))["guestUsed"]!.GetValue<bool>());
        Assert.Equal(HttpStatusCode.Created, (await visitor.PostAsJsonAsync(PositionHelpers.Url, new { title = "Another role", description = new string('x', 200) })).StatusCode);
        Assert.True((await SessionAsync(visitor))["guestUsed"]!.GetValue<bool>());
        var second = await visitor.PostAsJsonAsync(PositionHelpers.Url, new { title = "A third role", description = new string('x', 200) });
        await second.AssertProblemAsync(HttpStatusCode.Forbidden, "account_required");
        await (await visitor.DeleteAsync($"{PositionHelpers.Url}/{job}")).AssertProblemAsync(HttpStatusCode.Forbidden, "account_required");

        // The AI allowance of one try is small, and what is over it is done by the built-in rules.
        Assert.Equal("ai", await ReplyMethodAsync(visitor, job));
        Assert.Equal("ai", await ReplyMethodAsync(visitor, job));
        var over = await (await visitor.PostAsJsonAsync($"{PositionHelpers.Url}/{job}/reply", new { recruiterEmail = "" })).ReadJsonAsync();
        Assert.Equal("basic", over["method"]!.GetValue<string>());
        Assert.Contains(over["warnings"]!.AsArray(), w => w!.GetValue<string>().StartsWith("Your free try has used its AI allowance"));

        // Things that need an account say so: searching jobs is one.
        await (await visitor.GetAsync("/api/v1/job-search?keywords=Backend%20Engineer")).AssertProblemAsync(HttpStatusCode.Forbidden, "account_required");
        await (await visitor.GetAsync("/api/v1/job-search/defaults")).AssertProblemAsync(HttpStatusCode.Forbidden, "account_required");
        await (await visitor.GetAsync("/api/v1/learning/progress")).AssertProblemAsync(HttpStatusCode.Forbidden, "account_required");
        await (await visitor.PostAsync($"{Auth}/verify-email/resend", null)).AssertProblemAsync(HttpStatusCode.Forbidden, "account_required");

        // All free tries together have a daily allowance too (three here: two are used).
        var another = factory.Browser();
        await another.PostAsync($"{Auth}/guest", null);
        await another.SetBaseResumeAsync();
        var anotherJob = (await another.CreatePositionAsync())["id"]!.GetValue<string>();
        Assert.Equal("ai", await ReplyMethodAsync(another, anotherJob));
        var refused = await (await another.PostAsJsonAsync($"{PositionHelpers.Url}/{anotherJob}/reply", new { recruiterEmail = "" })).ReadJsonAsync();
        Assert.Contains(refused["warnings"]!.AsArray(), w => w!.GetValue<string>().StartsWith("Today's free tries have used their AI allowance"));
        // Each try sees only its own work.
        await (await another.GetAsync($"{PositionHelpers.Url}/{job}")).AssertProblemAsync(HttpStatusCode.NotFound, "not_found");

        // A try lasts a day. A minute before that it still works; after it, its session stops working at once,
        // and its work is removed with everything under it when the next one starts.
        Task<int> StartedAsync(TimeSpan ago) => factory.WithDbAsync(async db =>
        {
            foreach (var guest in await db.Users.Where(u => u.AuthProviderId.StartsWith("guest:")).ToListAsync()) guest.CreatedAt = DateTime.UtcNow - ago;
            return await db.SaveChangesAsync();
        });
        // A free try cannot add records through the API; whatever of a profile remained is still cleaned away.
        var etag = (await visitor.GetAsync("/api/v1/profile")).ETagOf();
        await (await visitor.SendJsonAsync(HttpMethod.Post, "/api/v1/profile/experience", new { employer = "A", title = "B" }, etag)).AssertProblemAsync(HttpStatusCode.Forbidden, "account_required");
        await (await visitor.SendJsonAsync(HttpMethod.Post, "/api/v1/profile/import/apply", new { }, etag)).AssertProblemAsync(HttpStatusCode.Forbidden, "account_required");
        await (await visitor.GetAsync("/api/v1/profile/import/base-resume")).AssertProblemAsync(HttpStatusCode.Forbidden, "account_required");
        await DeleteAccountTests.SeedProfileRecordsDirectlyAsync(factory);
        Assert.True(await DeleteAccountTests.ProfileRecordRowsAsync(factory) > 0);
        await StartedAsync(TimeSpan.FromHours(23.9));
        Assert.Equal(24, (await SessionAsync(visitor))["guestKeepHours"]!.GetValue<int>());
        Assert.Equal(HttpStatusCode.OK, (await visitor.GetAsync($"{PositionHelpers.Url}/{job}")).StatusCode);
        await StartedAsync(TimeSpan.FromHours(24.1));
        await (await visitor.GetAsync($"{PositionHelpers.Url}/{job}")).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");
        Assert.Equal(3, await factory.WithDbAsync(db => db.Positions.CountAsync())); // not cleared away yet, but out of reach
        var third = factory.Browser();
        Assert.Equal(HttpStatusCode.NoContent, (await third.PostAsync($"{Auth}/guest", null)).StatusCode);
        Assert.Equal(1, await factory.WithDbAsync(db => db.Users.CountAsync(u => u.AuthProviderId.StartsWith("guest:"))));
        Assert.Equal(0, await factory.WithDbAsync(db => db.Positions.CountAsync()));
        Assert.Equal(0, await DeleteAccountTests.ProfileRecordRowsAsync(factory)); // nothing of the full profile is left behind by the clean-up
        await (await visitor.GetAsync("/api/v1/resumes")).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");

        // Only so many tries may start from one network address in a day (three here), whatever the browser.
        var fourth = await factory.Browser().PostAsync($"{Auth}/guest", null);
        await fourth.AssertProblemAsync(HttpStatusCode.Forbidden, "account_required");
        // No address is stored, only a key made from it and the day.
        var keys = await factory.WithDbAsync(db => db.Set<CareerStudio.Modules.Identity.DataObjects.GuestVisit>().AsNoTracking().ToListAsync());
        Assert.Equal((1, 3, 64), (keys.Count, keys[0].Count, keys[0].AddressKey.Length));

        // "A day" is 24 hours, not "until midnight": tries from late yesterday count until they are a day old.
        var today = DateOnly.FromDateTime(DateTime.UtcNow);
        Task<int> MovedToYesterdayAsync(double hoursAgo) => factory.WithDbAsync(async db =>
        {
            await db.Set<CareerStudio.Modules.Identity.DataObjects.GuestVisit>().ExecuteDeleteAsync();
            db.Add(new CareerStudio.Modules.Identity.DataObjects.GuestVisit
            {
                AddressKey = CareerStudio.Modules.Identity.Managers.AccountManager.GuestAddressKey(today.AddDays(-1), "unknown"),
                Day = today.AddDays(-1), Count = 3, LastAt = DateTime.UtcNow.AddHours(-hoursAgo),
            });
            return await db.SaveChangesAsync();
        });
        await MovedToYesterdayAsync(23);
        await (await factory.Browser().PostAsync($"{Auth}/guest", null)).AssertProblemAsync(HttpStatusCode.Forbidden, "account_required");
        await MovedToYesterdayAsync(25);
        Assert.Equal(HttpStatusCode.NoContent, (await factory.Browser().PostAsync($"{Auth}/guest", null)).StatusCode);
    }
}

public class NoGuestTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    [Fact]
    public async Task A_copy_without_accounts_has_no_free_tries()
    {
        var client = factory.CreateClient();
        client.DefaultRequestHeaders.Add("X-CareerStudio-Client", "web");

        await (await client.PostAsync("/api/v1/auth/guest", null)).AssertProblemAsync(HttpStatusCode.Conflict, "accounts_off");
    }
}

/// <summary>On a copy of its own, so the free tries' shared daily allowance counted above is not disturbed.</summary>
public class GuestPrepPreviewTests(GuestFactory factory) : IClassFixture<GuestFactory>
{
    [Fact]
    public async Task A_visitor_gets_a_short_preview_of_interview_preparation_from_a_description_or_a_topic()
    {
        const string Url = "/api/v1/interview-prep/preview";
        const string Auth = "/api/v1/auth";
        factory.Model.Fail = false;
        // Nobody at all is refused: there is no one to count it against.
        await (await factory.Browser().PostAsJsonAsync(Url, new { topic = "Project manager" })).AssertProblemAsync(HttpStatusCode.Unauthorized, "unauthenticated");

        var visitor = factory.Browser();
        Assert.Equal(HttpStatusCode.NoContent, (await visitor.PostAsync($"{Auth}/guest", null)).StatusCode);
        await (await visitor.PostAsJsonAsync(Url, new { topic = " ", description = "" })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");
        await (await visitor.PostAsJsonAsync(Url, new { description = "too short" })).AssertProblemAsync(HttpStatusCode.UnprocessableEntity, "validation_failed");

        // More comes back from the writer than a visitor is shown.
        static JsonObject Topic(int n) => new() { ["topic"] = $"Topic {n}", ["priority"] = n == 6 ? "high" : "medium", ["profile_skill"] = null, ["what_to_know"] = new JsonArray($"Point {n}"), ["evidence"] = "" };
        static JsonObject Question(int n) => new() { ["question"] = $"Question {n}?", ["kind"] = "technical", ["topic"] = "", ["good_answer"] = new JsonArray("A point") };
        factory.Model.Answer = new JsonObject
        {
            ["role_focus"] = "You will run projects end to end.",
            ["expectations"] = new JsonArray(Enumerable.Range(1, 5).Select(n => (JsonNode)new JsonObject { ["area"] = $"Area {n}", ["why"] = "Because.", ["evidence"] = "made up" }).ToArray()),
            ["topics"] = new JsonArray(Enumerable.Range(1, 6).Select(n => (JsonNode)Topic(n)).ToArray()),
            ["questions"] = new JsonArray(Enumerable.Range(1, 5).Select(n => (JsonNode)Question(n)).ToArray()),
            ["stories"] = new JsonArray(new JsonObject { ["about"] = "x", ["from_work"] = "Somewhere", ["prompt"] = "Invented." }),
        }.ToJsonString();

        // From a topic alone.
        var byTopic = await (await visitor.PostAsJsonAsync(Url, new { topic = "Project manager" })).ReadJsonAsync();
        Assert.Equal(("ai", false, "You will run projects end to end."), (byTopic["method"]!.GetValue<string>(), byTopic["fromDescription"]!.GetValue<bool>(), byTopic["roleFocus"]!.GetValue<string>()));
        Assert.Equal((3, 4, 3), (byTopic["expectations"]!.AsArray().Count, byTopic["topics"]!.AsArray().Count, byTopic["questions"]!.AsArray().Count));
        Assert.Equal("Topic 6", byTopic["topics"]![0]!["topic"]!.GetValue<string>()); // the most important first
        Assert.Null(byTopic["topics"]![0]!["status"]);   // nothing is claimed about someone with no profile
        Assert.Null(byTopic["stories"]);
        Assert.Contains("preparing for interviews about: Project manager", factory.Model.UserInputs.Last());
        Assert.Contains("This is a short preview", factory.Model.UserInputs.Last());
        // The writer is told there is no profile: no skills, no work.
        Assert.Equal("[]", JsonNode.Parse(factory.Model.OutputsByTool["get_candidate"])!["skills"]!.ToJsonString());

        // From a job description: its own words are what evidence is checked against.
        const string Description = "Senior Project Manager for a banking client. You will plan releases, manage risk and report to stakeholders every week.";
        factory.Model.Answer = """{"role_focus":"Planning and risk.","expectations":[{"area":"Risk","why":"You own it.","evidence":"manage risk"},{"area":"Other","why":"Why.","evidence":"not in it"}],"topics":[],"questions":[],"stories":[]}""";
        var byDescription = await (await visitor.PostAsJsonAsync(Url, new { description = Description })).ReadJsonAsync();
        Assert.True(byDescription["fromDescription"]!.GetValue<bool>());
        Assert.Equal(["manage risk", ""], byDescription["expectations"]!.AsArray().Select(e => e!["evidence"]!.GetValue<string>()));
        Assert.Contains("plan releases, manage risk", factory.Model.UserInputs.Last());

        // Two previews for a free try; then an account is asked for. It did not use up the runs its tailored resume needs.
        var refused = await visitor.PostAsJsonAsync(Url, new { topic = "Scrum master" });
        await refused.AssertProblemAsync(HttpStatusCode.TooManyRequests, "preview_limit_reached");
        Assert.Contains("Create an account", (await refused.ReadJsonAsync())["detail"]!.GetValue<string>());
    }
}


/// <summary>The real queue: a request answers at once, whatever the sender does (code review M2 and L6).</summary>
public sealed class QueuedEmailFactory : EmailAccountsFactory
{
    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        base.ConfigureWebHost(builder);
        builder.ConfigureTestServices(services => services.AddSingleton<IEmailQueue>(sp => sp.GetRequiredService<EmailQueue>()));
    }
}

public class EmailQueueTests(QueuedEmailFactory factory) : IClassFixture<QueuedEmailFactory>
{
    private const string Auth = "/api/v1/auth";

    private async Task<(HttpStatusCode Status, TimeSpan Took)> ForgotAsync(HttpClient visitor, string email)
    {
        var timer = System.Diagnostics.Stopwatch.StartNew();
        var answer = await visitor.PostAsJsonAsync($"{Auth}/forgot-password", new { email });
        return (answer.StatusCode, timer.Elapsed);
    }

    private async Task WaitForAsync(Func<bool> done)
    {
        for (var i = 0; i < 300 && !done(); i++) await Task.Delay(100);
        Assert.True(done(), "The email was not sent in thirty seconds.");
    }

    [Fact]
    public async Task Forgot_password_answers_at_once_the_same_for_an_address_with_an_account_and_one_without_whatever_the_sender_does_and_the_email_is_sent_once()
    {
        var (_, email) = await factory.RegisteredAsync();
        var visitor = factory.Browser();
        var unknown = AccountsFactory.NewEmail();
        try
        {
            // A slow sender: the answer does not wait for it.
            await ForgotAsync(visitor, AccountsFactory.NewEmail()); // warm-up: the first request of a run is slow
            factory.Email.Delay = TimeSpan.FromSeconds(8);
            var known = await ForgotAsync(visitor, email);
            var none = await ForgotAsync(visitor, unknown);
            Assert.Equal((HttpStatusCode.NoContent, HttpStatusCode.NoContent), (known.Status, none.Status));
            Assert.True(known.Took < TimeSpan.FromSeconds(5), $"An address with an account waited {known.Took}.");
            Assert.True(none.Took < TimeSpan.FromSeconds(5), $"An address without one waited {none.Took}.");
            await WaitForAsync(() => factory.Email.CountTo(email) == 1);
            await Task.Delay(500);
            Assert.Equal(1, factory.Email.CountTo(email));
            Assert.Equal(0, factory.Email.CountTo(unknown));

            // A failing and a throwing sender: the same answer, and nothing about it in the answer.
            factory.Email.Delay = TimeSpan.Zero;
            factory.Email.Fail = true;
            Assert.Equal(HttpStatusCode.NoContent, (await ForgotAsync(visitor, unknown)).Status);
            factory.Email.Fail = false;
            factory.Email.Throw = true;
            Assert.Equal(HttpStatusCode.NoContent, (await ForgotAsync(visitor, unknown)).Status);
            var (_, known2) = await factory.RegisteredAsync();
            Assert.Equal(HttpStatusCode.NoContent, (await ForgotAsync(visitor, known2)).Status);
        }
        finally
        {
            factory.Email.Delay = TimeSpan.Zero;
            factory.Email.Fail = false;
            factory.Email.Throw = false;
        }
    }

    [Fact]
    public async Task Sign_up_answers_the_same_for_a_new_address_and_one_that_has_an_account_even_when_the_sender_fails()
    {
        var (_, taken) = await factory.RegisteredAsync();
        var client = factory.Browser();
        try
        {
            factory.Email.Fail = true;
            async Task<HttpStatusCode> SignUpAsync(string address)
            {
                using var form = new MultipartFormDataContent { { new StringContent("Avery"), "firstName" }, { new StringContent("Example"), "lastName" }, { new StringContent(address), "email" } };
                return (await client.PostAsync($"{Auth}/sign-up", form)).StatusCode;
            }
            var fresh = AccountsFactory.NewEmail();
            Assert.Equal(await SignUpAsync(taken), await SignUpAsync(fresh));
            Assert.Equal(HttpStatusCode.NoContent, await SignUpAsync(AccountsFactory.NewEmail()));
        }
        finally { factory.Email.Fail = false; }
    }

    [Fact]
    public async Task Resending_the_sign_up_link_answers_the_same_for_every_address_and_sends_once_to_one_that_was_started()
    {
        var client = factory.Browser();
        var started = AccountsFactory.NewEmail();
        using (var form = new MultipartFormDataContent { { new StringContent("Avery"), "firstName" }, { new StringContent("Example"), "lastName" }, { new StringContent(started), "email" } })
            Assert.Equal(HttpStatusCode.NoContent, (await client.PostAsync($"{Auth}/sign-up", form)).StatusCode);
        await WaitForAsync(() => factory.Email.CountTo(started) == 1);
        var (_, confirmed) = await factory.RegisteredAsync();
        var unknown = AccountsFactory.NewEmail();
        // Past the minute between emails, by moving the sent time of the link back.
        await factory.WithDbAsync(async db =>
        {
            await db.Set<CareerStudio.Modules.Identity.DataObjects.AccountToken>().ExecuteUpdateAsync(t => t.SetProperty(x => x.CreatedAt, x => x.CreatedAt.AddMinutes(-10)));
            return 0;
        });
        var answers = new List<HttpStatusCode>();
        foreach (var address in new[] { started, confirmed, unknown })
            answers.Add((await client.PostAsJsonAsync($"{Auth}/sign-up/resend", new { email = address })).StatusCode);
        Assert.Equal([HttpStatusCode.NoContent, HttpStatusCode.NoContent, HttpStatusCode.NoContent], answers);
        await WaitForAsync(() => factory.Email.CountTo(started) == 2);
        await Task.Delay(500);
        Assert.Equal(2, factory.Email.CountTo(started));
        Assert.Equal(0, factory.Email.CountTo(unknown));
    }

    [Fact]
    public async Task With_the_queue_full_sign_up_answers_the_same_for_a_new_address_and_one_that_has_an_account()
    {
        var (_, taken) = await factory.RegisteredAsync();
        var queue = factory.Services.GetRequiredService<EmailQueue>();
        var release = new TaskCompletionSource();
        try
        {
            // The worker is held on the first, and the 200 behind it fill the queue.
            var filled = 0;
            while (filled < 1000 && queue.TryEnqueueWork(async (_, _) => await release.Task)) filled++;
            Assert.InRange(filled, 1, EmailQueue.Capacity + 1); // it refused: the queue is full
            var client = factory.Browser();
            async Task<HttpStatusCode> SignUpAsync(string address)
            {
                using var form = new MultipartFormDataContent { { new StringContent("Avery"), "firstName" }, { new StringContent("Example"), "lastName" }, { new StringContent(address), "email" } };
                return (await client.PostAsync($"{Auth}/sign-up", form)).StatusCode;
            }
            var fresh = await SignUpAsync(AccountsFactory.NewEmail());
            var known = await SignUpAsync(taken);
            Assert.Equal(HttpStatusCode.NoContent, fresh);
            Assert.Equal(known, fresh);
        }
        finally { release.SetResult(); }
    }
}
