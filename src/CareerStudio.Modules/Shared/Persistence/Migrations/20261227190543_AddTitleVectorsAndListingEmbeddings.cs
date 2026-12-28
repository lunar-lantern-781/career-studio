using System;
using Microsoft.Data.SqlTypes;
using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CareerStudio.Modules.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddTitleVectorsAndListingEmbeddings : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "TitleHash",
                table: "JobEmbeddings",
                type: "nvarchar(64)",
                maxLength: 64,
                nullable: true);

            migrationBuilder.AddColumn<SqlVector<float>>(
                name: "TitleVector",
                table: "JobEmbeddings",
                type: "vector(512)",
                nullable: true);

            migrationBuilder.CreateTable(
                name: "ListingEmbeddings",
                columns: table => new
                {
                    ListingId = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false),
                    Vector = table.Column<SqlVector<float>>(type: "vector(512)", nullable: false),
                    TitleVector = table.Column<SqlVector<float>>(type: "vector(512)", nullable: true),
                    ContentHash = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    Model = table.Column<string>(type: "nvarchar(60)", maxLength: 60, nullable: false),
                    EmbeddedAt = table.Column<DateTime>(type: "datetime2", nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_ListingEmbeddings", x => x.ListingId);
                });

            migrationBuilder.CreateIndex(
                name: "IX_ListingEmbeddings_EmbeddedAt",
                table: "ListingEmbeddings",
                column: "EmbeddedAt");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "ListingEmbeddings");

            migrationBuilder.DropColumn(
                name: "TitleHash",
                table: "JobEmbeddings");

            migrationBuilder.DropColumn(
                name: "TitleVector",
                table: "JobEmbeddings");
        }
    }
}
