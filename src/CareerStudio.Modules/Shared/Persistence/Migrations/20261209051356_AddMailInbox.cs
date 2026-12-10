using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CareerStudio.Modules.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddMailInbox : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "JobLead",
                columns: table => new
                {
                    Id = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    UserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    Source = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false),
                    MessageKey = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    FromName = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    FromAddress = table.Column<string>(type: "nvarchar(320)", maxLength: 320, nullable: false),
                    Subject = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: false),
                    ReceivedAt = table.Column<DateTime>(type: "datetime2", nullable: false),
                    Title = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: false),
                    Company = table.Column<string>(type: "nvarchar(200)", maxLength: 200, nullable: true),
                    Location = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: true),
                    Terms = table.Column<string>(type: "nvarchar(400)", maxLength: 400, nullable: true),
                    Description = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    Method = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false),
                    Status = table.Column<string>(type: "nvarchar(12)", maxLength: 12, nullable: false),
                    PositionId = table.Column<Guid>(type: "uniqueidentifier", nullable: true),
                    DigestedAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_JobLead", x => x.Id);
                    table.ForeignKey(
                        name: "FK_JobLead_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateTable(
                name: "MailSettings",
                columns: table => new
                {
                    UserId = table.Column<Guid>(type: "uniqueidentifier", nullable: false),
                    ForwardKey = table.Column<string>(type: "nvarchar(32)", maxLength: 32, nullable: false),
                    ForwardConfirmCode = table.Column<string>(type: "nvarchar(20)", maxLength: 20, nullable: true),
                    ForwardConfirmLink = table.Column<string>(type: "nvarchar(600)", maxLength: 600, nullable: true),
                    ForwardConfirmAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    GmailAddress = table.Column<string>(type: "nvarchar(320)", maxLength: 320, nullable: true),
                    GmailToken = table.Column<string>(type: "nvarchar(max)", nullable: true),
                    GmailConnectedAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    GmailCheckedAt = table.Column<DateTime>(type: "datetime2", nullable: true),
                    GmailProblem = table.Column<string>(type: "nvarchar(300)", maxLength: 300, nullable: true),
                    DigestOn = table.Column<bool>(type: "bit", nullable: false),
                    DigestHour = table.Column<int>(type: "int", nullable: false),
                    TimeZone = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    DigestRanOn = table.Column<DateOnly>(type: "date", nullable: true),
                    CountDay = table.Column<DateOnly>(type: "date", nullable: true),
                    ReadsToday = table.Column<int>(type: "int", nullable: false),
                    ReceivedToday = table.Column<int>(type: "int", nullable: false),
                    ChecksToday = table.Column<int>(type: "int", nullable: false),
                    CreatedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_MailSettings", x => x.UserId);
                    table.ForeignKey(
                        name: "FK_MailSettings_Users_UserId",
                        column: x => x.UserId,
                        principalTable: "Users",
                        principalColumn: "Id",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_JobLead_UserId_MessageKey",
                table: "JobLead",
                columns: new[] { "UserId", "MessageKey" },
                unique: true);

            migrationBuilder.CreateIndex(
                name: "IX_JobLead_UserId_Status_ReceivedAt",
                table: "JobLead",
                columns: new[] { "UserId", "Status", "ReceivedAt" });

            migrationBuilder.CreateIndex(
                name: "IX_MailSettings_ForwardKey",
                table: "MailSettings",
                column: "ForwardKey",
                unique: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "JobLead");

            migrationBuilder.DropTable(
                name: "MailSettings");
        }
    }
}
