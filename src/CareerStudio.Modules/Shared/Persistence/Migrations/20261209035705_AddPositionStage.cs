using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CareerStudio.Modules.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddPositionStage : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "Stage",
                table: "Positions",
                type: "nvarchar(20)",
                maxLength: 20,
                nullable: false,
                defaultValue: "saved");

            migrationBuilder.AddColumn<DateTime>(
                name: "StageChangedAt",
                table: "Positions",
                type: "datetime2",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "Stage",
                table: "Positions");

            migrationBuilder.DropColumn(
                name: "StageChangedAt",
                table: "Positions");
        }
    }
}
