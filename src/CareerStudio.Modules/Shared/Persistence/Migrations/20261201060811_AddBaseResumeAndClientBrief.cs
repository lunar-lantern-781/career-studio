using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CareerStudio.Modules.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddBaseResumeAndClientBrief : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "BaseResumeId",
                table: "Profiles",
                type: "uniqueidentifier",
                nullable: true);

            migrationBuilder.AddColumn<DateTime>(
                name: "ClientBriefAt",
                table: "Positions",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ClientBriefJson",
                table: "Positions",
                type: "nvarchar(max)",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ClientBriefModel",
                table: "Positions",
                type: "nvarchar(100)",
                maxLength: 100,
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "BaseResumeId",
                table: "Profiles");

            migrationBuilder.DropColumn(
                name: "ClientBriefAt",
                table: "Positions");

            migrationBuilder.DropColumn(
                name: "ClientBriefJson",
                table: "Positions");

            migrationBuilder.DropColumn(
                name: "ClientBriefModel",
                table: "Positions");
        }
    }
}
