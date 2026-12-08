using System;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CareerStudio.Modules.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddJobSearch : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "JobSearchResult",
                columns: table => new
                {
                    QueryKey = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    ResultsJson = table.Column<string>(type: "nvarchar(max)", nullable: false),
                    FetchedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_JobSearchResult", x => x.QueryKey);
                });

            migrationBuilder.CreateTable(
                name: "JobSearchUse",
                columns: table => new
                {
                    Scope = table.Column<string>(type: "nvarchar(40)", maxLength: 40, nullable: false),
                    Period = table.Column<string>(type: "nvarchar(10)", maxLength: 10, nullable: false),
                    Count = table.Column<int>(type: "int", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_JobSearchUse", x => new { x.Scope, x.Period });
                });

            migrationBuilder.CreateIndex(
                name: "IX_JobSearchResult_FetchedAt",
                table: "JobSearchResult",
                column: "FetchedAt");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "JobSearchResult");

            migrationBuilder.DropTable(
                name: "JobSearchUse");
        }
    }
}
