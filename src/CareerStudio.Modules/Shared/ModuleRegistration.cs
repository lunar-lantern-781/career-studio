using CareerStudio.Modules.Shared.Persistence;
using CareerStudio.Modules.Exports.ExternalServices;
using CareerStudio.Modules.Exports.Managers;
using CareerStudio.Modules.Ai.ExternalServices;
using CareerStudio.Modules.Jobs.BusinessObjects;
using CareerStudio.Modules.Jobs.ExternalServices;
using CareerStudio.Modules.Jobs.Managers;
using CareerStudio.Modules.Profiles.BusinessObjects;
using CareerStudio.Modules.Profiles.ExternalServices;
using CareerStudio.Modules.Profiles.Managers;
using CareerStudio.Modules.Resumes.Managers;
using CareerStudio.Modules.Templates.Managers;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;

namespace CareerStudio.Modules.Shared;

public static class ModuleRegistration
{
    /// <summary>Registers persistence, storage and application services shared by the API and the worker.</summary>
    public static IServiceCollection AddCareerStudioCore(this IServiceCollection services, IConfiguration configuration)
    {
        services.TryAddSingleton(TimeProvider.System);

        services.AddDbContext<CareerStudioDbContext>(options =>
        {
            var connectionString = configuration.GetConnectionString("CareerStudio")
                ?? throw new InvalidOperationException("ConnectionStrings:CareerStudio is not configured.");
            options.UseSqlServer(connectionString);
        });
        services.AddScoped<ICareerStudioDb>(sp => sp.GetRequiredService<CareerStudioDbContext>());
        services.AddScoped<DatabaseInitializer>();

        services.Configure<StorageOptions>(configuration.GetSection("Storage"));
        services.AddSingleton<IArtifactStore, FileSystemArtifactStore>();

        services.AddScoped<TemplateManager>();
        services.AddScoped<ResumeManager>();
        services.AddScoped<SourceFileManager>();
        services.AddScoped<DownloadManager>();
        services.AddScoped<IPageTargets, TailoringPageTargets>();
        services.AddSingleton(_ => RoleCatalog.Default);
        services.AddSingleton(_ => EducationCatalog.Default);
        services.AddSingleton(_ => RelatedSkills.Default);
        services.AddScoped<ProfileManager>();
        services.AddScoped<CareerStudio.Modules.Jobs.Managers.PositionListingManager>();
        services.AddScoped<CareerStudio.Modules.Jobs.Managers.TodayManager>();
        services.AddScoped<CareerStudio.Modules.Jobs.Managers.JobListManager>();
        services.AddSingleton<Inbox.Managers.PrepareRunner>();
        services.AddScoped<ProfileRecordsManager>();
        services.AddScoped<ProfileImportRecordsManager>();
        services.AddSingleton(sp => new RuleBasedResumeExtractor(sp.GetRequiredService<RoleCatalog>(), sp.GetRequiredService<RelatedSkills>()));
        services.Configure<OpenAiOptions>(configuration.GetSection("OpenAI"));
        services.AddHttpClient<IResumeAiExtractor, OpenAiResumeExtractor>();
        services.AddSingleton<Ai.BusinessObjects.AiUsageLog>();
        services.Configure<Identity.Managers.AccountOptions>(configuration.GetSection("Auth"));
        services.Configure<Identity.Managers.GuestOptions>(configuration.GetSection("Guests"));
        services.Configure<Identity.ExternalServices.EmailOptions>(configuration.GetSection("Email"));
        services.Configure<Identity.ExternalServices.ZeptoMailOptions>(configuration.GetSection("ZeptoMail"));
        services.AddSingleton<Identity.ExternalServices.EmailQueue>();
        services.AddSingleton<Identity.ExternalServices.IEmailQueue>(sp => sp.GetRequiredService<Identity.ExternalServices.EmailQueue>());
        services.AddHostedService(sp => sp.GetRequiredService<Identity.ExternalServices.EmailQueue>());
        services.AddHttpClient<Identity.ExternalServices.IEmailSender, Identity.ExternalServices.ZeptoMailSender>();
        services.AddScoped<Identity.Managers.AccountManager>();
        services.Configure<Ai.Managers.AiBudgetOptions>(configuration.GetSection("Ai"));
        services.AddScoped<Ai.Managers.AiBudget>();
        services.AddScoped<ResumeImportManager>();
        services.AddHttpClient<IAgentModel, OpenAiResponsesModel>();
        services.AddHttpClient<IClientResearcher, OpenAiClientResearcher>();
        services.AddSingleton(sp => new BasicJobAnalyzer(sp.GetRequiredService<RuleBasedResumeExtractor>()));
        services.AddScoped<PositionManager>();
        services.AddScoped<JobResumeManager>();
        services.AddSingleton(sp => new BasicTailor(sp.GetRequiredService<RuleBasedResumeExtractor>()));
        services.AddScoped<TailoringManager>();
        services.AddScoped<ReplyManager>();
        services.AddScoped<InterviewPrepManager>();
        services.Configure<JobSearchOptions>(configuration.GetSection("JobSearch"));
        services.AddHttpClient<IJobSearchProvider, JSearchProvider>();
        services.Configure<JobInventoryOptions>(configuration.GetSection("JobInventory"));
        services.Configure<UsaJobsOptions>(configuration.GetSection(UsaJobsOptions.Section));
        // One connector per hiring system (ADR 0050), sharing the one careful way of asking (retries, backoff, a gap per service).
        services.AddHttpClient<BoardHttp>(client => client.Timeout = TimeSpan.FromSeconds(90));
        services.AddTransient<IJobSource, GreenhouseSource>();
        services.AddTransient<IJobSource, LeverSource>();
        services.AddTransient<IJobSource, AshbySource>();
        services.AddTransient<IJobSource, SmartRecruitersSource>();
        services.AddTransient<IJobSource, UsaJobsSource>();
        services.AddTransient<IJobSource, HackerNewsSource>();
        services.AddTransient<IJobBoardReader, JobBoardReader>();
        // Finding jobs by meaning (ADR 0056): off unless switched on, and every part of it answers "nothing" rather than failing a search.
        services.Configure<JobSemanticOptions>(configuration.GetSection(JobSemanticOptions.Section));
        services.AddHttpClient<IJobEmbedder, OpenAiJobEmbedder>();
        services.AddScoped<JobEmbeddingBudget>();
        services.AddScoped<JobSemanticManager>();
        services.AddSingleton<EmbeddingGuards>();
        services.AddSingleton<JobQueryEmbedder>();
        services.AddScoped<JobSimilarManager>();
        services.AddHostedService<JobEmbeddingService>();
        services.AddSingleton<JobIngestionQueue>();
        services.AddHostedService<JobIngestionService>();
        services.AddHostedService<JobSyncScheduler>();
        services.Configure<Network.Managers.NetworkOptions>(configuration.GetSection(Network.Managers.NetworkOptions.Section));
        services.AddScoped<Network.Managers.NetworkManager>();
        services.AddSingleton<EmployerDiscoveryQueue>();
        services.AddHostedService<EmployerDiscoveryService>();
        services.AddScoped<JobInventoryManager>();
        services.AddScoped<JobSearchManager>();
        services.AddScoped<Portfolios.Managers.PortfolioManager>();
        services.AddScoped<Learning.Managers.LearningManager>();
        services.AddScoped<Learning.Managers.LessonWriterManager>();
        services.Configure<Learning.ExternalServices.CodeRunnerOptions>(configuration.GetSection("CodeRunner"));
        services.AddHttpClient<Learning.ExternalServices.ICodeRunner, Learning.ExternalServices.Judge0Runner>();
        services.AddScoped<Learning.Managers.CodeRunManager>();
        services.Configure<Inbox.Managers.MailOptions>(configuration.GetSection("Mail"));
        services.Configure<Inbox.ExternalServices.GmailOptions>(configuration.GetSection("Gmail"));
        services.AddHttpClient<Inbox.ExternalServices.IGmailClient, Inbox.ExternalServices.GoogleGmailClient>();
        services.AddHttpClient<Inbox.ExternalServices.IMailSender, Inbox.ExternalServices.GoogleMailSender>();
        services.AddSingleton<Inbox.BusinessObjects.TokenVault>();
        services.AddScoped<Inbox.Managers.ReplySendManager>();
        services.AddScoped<Inbox.Managers.ReplySendRetention>();
        services.AddHostedService<Inbox.Managers.ReplySendCleanupService>();
        services.AddScoped<Inbox.Managers.MailIntake>();
        services.AddScoped<Inbox.Managers.MailManager>();
        services.AddScoped<Inbox.Managers.MailPrepManager>();
        return services;
    }
}
