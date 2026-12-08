using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CareerStudio.Modules.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddPageTargets : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<int>(
                name: "PageTarget",
                table: "PositionTailorings",
                type: "int",
                nullable: true);

            migrationBuilder.AddColumn<int>(
                name: "PageTarget",
                table: "Positions",
                type: "int",
                nullable: true);
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "PageTarget",
                table: "PositionTailorings");

            migrationBuilder.DropColumn(
                name: "PageTarget",
                table: "Positions");
        }
    }
}
