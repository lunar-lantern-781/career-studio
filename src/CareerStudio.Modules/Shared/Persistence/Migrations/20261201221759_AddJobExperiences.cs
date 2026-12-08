using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CareerStudio.Modules.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddJobExperiences : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<DateTime>(
                name: "ExperienceChangedAt",
                table: "Positions",
                type: "datetime2",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "ExtraExperienceJson",
                table: "Positions",
                type: "nvarchar(max)",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "ExperienceChangedAt",
                table: "Positions");

            migrationBuilder.DropColumn(
                name: "ExtraExperienceJson",
                table: "Positions");
        }
    }
}
