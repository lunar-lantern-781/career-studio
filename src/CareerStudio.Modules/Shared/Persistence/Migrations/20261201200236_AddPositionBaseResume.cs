using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CareerStudio.Modules.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddPositionBaseResume : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<Guid>(
                name: "BaseResumeId",
                table: "Positions",
                type: "uniqueidentifier",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "BaseResumeId",
                table: "Positions");
        }
    }
}
