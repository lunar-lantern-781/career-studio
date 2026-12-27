using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CareerStudio.Modules.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddReplySendReview : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_ReplySends_LeadId_ReplyVersion",
                table: "ReplySends");

            migrationBuilder.AddColumn<bool>(
                name: "Anonymised",
                table: "ReplySends",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<bool>(
                name: "ConfirmedByPerson",
                table: "ReplySends",
                type: "bit",
                nullable: false,
                defaultValue: false);

            migrationBuilder.AddColumn<string>(
                name: "ContentHash",
                table: "ReplySends",
                type: "nvarchar(64)",
                maxLength: 64,
                nullable: false,
                defaultValue: "");

            migrationBuilder.AddColumn<DateTime>(
                name: "ResolvedAt",
                table: "ReplySends",
                type: "datetime2",
                nullable: true);

            migrationBuilder.CreateIndex(
                name: "IX_ReplySends_CreatedAt",
                table: "ReplySends",
                column: "CreatedAt");

            migrationBuilder.CreateIndex(
                name: "IX_ReplySends_LeadId_ReplyVersion",
                table: "ReplySends",
                columns: new[] { "LeadId", "ReplyVersion" },
                unique: true,
                filter: "[Status] <> 'failed' AND [Anonymised] = 0");

            migrationBuilder.CreateIndex(
                name: "IX_ReplySendAudit_At",
                table: "ReplySendAudit",
                column: "At");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropIndex(
                name: "IX_ReplySends_CreatedAt",
                table: "ReplySends");

            migrationBuilder.DropIndex(
                name: "IX_ReplySends_LeadId_ReplyVersion",
                table: "ReplySends");

            migrationBuilder.DropIndex(
                name: "IX_ReplySendAudit_At",
                table: "ReplySendAudit");

            migrationBuilder.DropColumn(
                name: "Anonymised",
                table: "ReplySends");

            migrationBuilder.DropColumn(
                name: "ConfirmedByPerson",
                table: "ReplySends");

            migrationBuilder.DropColumn(
                name: "ContentHash",
                table: "ReplySends");

            migrationBuilder.DropColumn(
                name: "ResolvedAt",
                table: "ReplySends");

            migrationBuilder.CreateIndex(
                name: "IX_ReplySends_LeadId_ReplyVersion",
                table: "ReplySends",
                columns: new[] { "LeadId", "ReplyVersion" },
                unique: true,
                filter: "[Status] <> 'failed'");
        }
    }
}
