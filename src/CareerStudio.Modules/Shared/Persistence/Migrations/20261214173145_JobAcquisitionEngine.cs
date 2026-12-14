using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CareerStudio.Modules.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class JobAcquisitionEngine : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CanonicalKey",
                table: "InventoryJobs",
                type: "nvarchar(32)",
                maxLength: 32,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<DateTime>(
                name: "ExpiresAt",
                table: "InventoryJobs",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Industry",
                table: "InventoryJobs",
                type: "nvarchar(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SalaryCurrency",
                table: "InventoryJobs",
                type: "nvarchar(3)",
                maxLength: 3,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "SalaryMax",
                table: "InventoryJobs",
                type: "decimal(12,2)",
                precision: 12,
                scale: 2,
                nullable: true);

            migrationBuilder.AddColumn<decimal>(
                name: "SalaryMin",
                table: "InventoryJobs",
                type: "decimal(12,2)",
                precision: 12,
                scale: 2,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "SalaryPeriod",
                table: "InventoryJobs",
                type: "nvarchar(10)",
                maxLength: 10,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Status",
                table: "InventoryJobs",
                type: "nvarchar(12)",
                maxLength: 12,
                nullable: false,
                defaultValue: "active");

            migrationBuilder.AddColumn<string>(
                name: "WorkplaceType",
                table: "InventoryJobs",
                type: "nvarchar(10)",
                maxLength: 10,
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "Complete",
                table: "IngestionRuns",
                type: "bit",
                nullable: false,
                defaultValue: true);

            migrationBuilder.AddColumn<int>(
                name: "Requests",
                table: "IngestionRuns",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "Retries",
                table: "IngestionRuns",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<int>(
                name: "ConsecutiveFailures",
                table: "Employers",
                type: "int",
                nullable: false,
                defaultValue: 0);

            migrationBuilder.AddColumn<string>(
                name: "Industry",
                table: "Employers",
                type: "nvarchar(80)",
                maxLength: 80,
                nullable: true);

            migrationBuilder.AddColumn<bool>(
                name: "NameConfirmed",
                table: "Employers",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<DateTime>(
                name: "NextRunAt",
                table: "Employers",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Origin",
                table: "Employers",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "owner");

            migrationBuilder.AddColumn<DateTime>(
                name: "ValidatedAt",
                table: "Employers",
                type: "datetime2",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "EmployerCandidates",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Name = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    Industry = table.Column<string>(type: "nvarchar(80)", maxLength: 80, nullable: true),
                    Origin = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    Slugs = table.Column<string>(type: "nvarchar(400)", maxLength: 400, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    CheckedAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    Attempts = table.Column<int>(type: "int", nullable: false),
                    FoundAts = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: true),
                    FoundBoard = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: true),
                    FoundJobs = table.Column<int>(type: "int", nullable: false),
                    NameConfirmed = table.Column<bool>(type: "bit", nullable: false),
                    Note = table.Column<string>(type: "nvarchar(400)", maxLength: 400, nullable: true),
                    EmployerId = table.Column<Guid>(type: "uniqueidentifier", nullable: true)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_EmployerCandidates", x => x.Id);
                });

            migrationBuilder.CreateIndex(
                name: "IX_InventoryJobs_Active_CanonicalKey",
                table: "InventoryJobs",
                columns: new[] { "Active", "CanonicalKey" });

            migrationBuilder.CreateIndex(
                name: "IX_IngestionRuns_StartedAt",
                table: "IngestionRuns",
                column: "StartedAt");

            migrationBuilder.CreateIndex(
                name: "IX_Employers_Enabled_NextRunAt",
                table: "Employers",
                columns: new[] { "Enabled", "NextRunAt" });

            migrationBuilder.CreateIndex(
                name: "IX_EmployerCandidates_Name",
                table: "EmployerCandidates",
                column: "Name",
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_EmployerCandidates_Status_CheckedAt",
                table: "EmployerCandidates",
                columns: new[] { "Status", "CheckedAt" });

            // Jobs kept before statuses existed: open ones are active, the others closed.
            migrationBuilder.Sql("UPDATE InventoryJobs SET Status = CASE WHEN Active = 1 THEN 'active' ELSE 'closed' END;");
            // The boards proposed to start with (ADR 0048) are marked as such, and as technology employers.
            migrationBuilder.Sql(@"UPDATE e SET Origin = 'seed', Industry = COALESCE(e.Industry, 'Technology'), NameConfirmed = 1, ValidatedAt = e.LastSuccessAt
FROM Employers e JOIN (VALUES (N'greenhouse', N'stripe'), (N'greenhouse', N'databricks'), (N'greenhouse', N'anthropic'), (N'greenhouse', N'cloudflare'), (N'greenhouse', N'mongodb'), (N'greenhouse', N'datadog'), (N'greenhouse', N'doordashusa'), (N'greenhouse', N'elastic'), (N'greenhouse', N'zscaler'), (N'greenhouse', N'okta'), (N'greenhouse', N'waymo'), (N'greenhouse', N'samsara'), (N'greenhouse', N'brex'), (N'greenhouse', N'toast'), (N'greenhouse', N'roblox'), (N'greenhouse', N'coinbase'), (N'greenhouse', N'gitlab'), (N'greenhouse', N'flexport'), (N'greenhouse', N'affirm'), (N'greenhouse', N'robinhood'), (N'greenhouse', N'block'), (N'greenhouse', N'reddit'), (N'greenhouse', N'airbnb'), (N'greenhouse', N'oscar'), (N'greenhouse', N'scaleai'), (N'greenhouse', N'figma'), (N'greenhouse', N'lyft'), (N'greenhouse', N'intercom'), (N'greenhouse', N'pinterest'), (N'greenhouse', N'asana'), (N'greenhouse', N'instacart'), (N'greenhouse', N'twilio'), (N'greenhouse', N'epicgames'), (N'greenhouse', N'dropbox'), (N'greenhouse', N'nuro'), (N'greenhouse', N'gusto'), (N'greenhouse', N'vercel'), (N'greenhouse', N'chime'), (N'greenhouse', N'upstart'), (N'greenhouse', N'faire'), (N'greenhouse', N'carta'), (N'greenhouse', N'duolingo'), (N'greenhouse', N'sofi'), (N'greenhouse', N'pagerduty'), (N'greenhouse', N'hubspotjobs'), (N'greenhouse', N'twitch'), (N'greenhouse', N'peloton'), (N'greenhouse', N'coursera'), (N'greenhouse', N'mixpanel'), (N'greenhouse', N'newrelic'), (N'greenhouse', N'checkr'), (N'greenhouse', N'yext'), (N'greenhouse', N'discord'), (N'greenhouse', N'squarespace'), (N'greenhouse', N'tripadvisor'), (N'greenhouse', N'airtable'), (N'greenhouse', N'hellofresh'), (N'lever', N'veeva'), (N'lever', N'palantir'), (N'lever', N'zoox'), (N'lever', N'matchgroup'), (N'lever', N'ro'), (N'lever', N'outreach'), (N'lever', N'wealthfront'), (N'lever', N'anchorage'), (N'ashby', N'openai'), (N'ashby', N'harvey'), (N'ashby', N'ramp'), (N'ashby', N'notion'), (N'ashby', N'perplexity'), (N'ashby', N'elevenlabs'), (N'ashby', N'supabase'), (N'ashby', N'1password'), (N'ashby', N'modal'), (N'ashby', N'vanta'), (N'ashby', N'docker'), (N'ashby', N'replit'), (N'ashby', N'linear'), (N'ashby', N'posthog'), (N'ashby', N'quora'), (N'ashby', N'zapier')) AS s(Ats, BoardId) ON s.Ats = e.Ats AND s.BoardId = e.BoardId;");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "EmployerCandidates");

            migrationBuilder.DropIndex(
                name: "IX_InventoryJobs_Active_CanonicalKey",
                table: "InventoryJobs");

            migrationBuilder.DropIndex(
                name: "IX_IngestionRuns_StartedAt",
                table: "IngestionRuns");

            migrationBuilder.DropIndex(
                name: "IX_Employers_Enabled_NextRunAt",
                table: "Employers");

            migrationBuilder.DropColumn(
                name: "CanonicalKey",
                table: "InventoryJobs");

            migrationBuilder.DropColumn(
                name: "ExpiresAt",
                table: "InventoryJobs");

            migrationBuilder.DropColumn(
                name: "Industry",
                table: "InventoryJobs");

            migrationBuilder.DropColumn(
                name: "SalaryCurrency",
                table: "InventoryJobs");

            migrationBuilder.DropColumn(
                name: "SalaryMax",
                table: "InventoryJobs");

            migrationBuilder.DropColumn(
                name: "SalaryMin",
                table: "InventoryJobs");

            migrationBuilder.DropColumn(
                name: "SalaryPeriod",
                table: "InventoryJobs");

            migrationBuilder.DropColumn(
                name: "Status",
                table: "InventoryJobs");

            migrationBuilder.DropColumn(
                name: "WorkplaceType",
                table: "InventoryJobs");

            migrationBuilder.DropColumn(
                name: "Complete",
                table: "IngestionRuns");

            migrationBuilder.DropColumn(
                name: "Requests",
                table: "IngestionRuns");

            migrationBuilder.DropColumn(
                name: "Retries",
                table: "IngestionRuns");

            migrationBuilder.DropColumn(
                name: "ConsecutiveFailures",
                table: "Employers");

            migrationBuilder.DropColumn(
                name: "Industry",
                table: "Employers");

            migrationBuilder.DropColumn(
                name: "NameConfirmed",
                table: "Employers");

            migrationBuilder.DropColumn(
                name: "NextRunAt",
                table: "Employers");

            migrationBuilder.DropColumn(
                name: "Origin",
                table: "Employers");

            migrationBuilder.DropColumn(
                name: "ValidatedAt",
                table: "Employers");
        }
    }
}
