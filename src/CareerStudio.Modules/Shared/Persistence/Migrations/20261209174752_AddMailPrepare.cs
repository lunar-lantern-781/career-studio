using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CareerStudio.Modules.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddMailPrepare : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<bool>(
                name: "AutoPrepare",
                table: "MailSettings",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<int>(
                name: "AutoPrepareMin",
                table: "MailSettings",
                type: "int",
                nullable: false,
                defaultValue: 1);

            migrationBuilder.AddColumn<bool>(
                name: "GmailCanDraft",
                table: "MailSettings",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "DraftId",
                table: "JobLead",
                type: "nvarchar(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "GmailThreadId",
                table: "JobLead",
                type: "nvarchar(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "MessageIdHeader",
                table: "JobLead",
                type: "nvarchar(500)",
                maxLength: 500,
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "PrepNotesJson",
                table: "JobLead",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "PreparedAt",
                table: "JobLead",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ReplyTo",
                table: "JobLead",
                type: "nvarchar(320)",
                maxLength: 320,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "AutoPrepare",
                table: "MailSettings");

            migrationBuilder.DropColumn(
                name: "AutoPrepareMin",
                table: "MailSettings");

            migrationBuilder.DropColumn(
                name: "GmailCanDraft",
                table: "MailSettings");

            migrationBuilder.DropColumn(
                name: "DraftId",
                table: "JobLead");

            migrationBuilder.DropColumn(
                name: "GmailThreadId",
                table: "JobLead");

            migrationBuilder.DropColumn(
                name: "MessageIdHeader",
                table: "JobLead");

            migrationBuilder.DropColumn(
                name: "PrepNotesJson",
                table: "JobLead");

            migrationBuilder.DropColumn(
                name: "PreparedAt",
                table: "JobLead");

            migrationBuilder.DropColumn(
                name: "ReplyTo",
                table: "JobLead");
        }
    }
}
