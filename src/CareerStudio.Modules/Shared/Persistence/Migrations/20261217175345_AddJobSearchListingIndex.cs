using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace CareerStudio.Modules.Shared.Persistence.Migrations
{
    /// <inheritdoc />
    public partial class AddJobSearchListingIndex : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.CreateTable(
                name: "JobSearchListing",
                columns: table => new
                {
                    QueryKey = table.Column<string>(type: "nvarchar(64)", maxLength: 64, nullable: false),
                    ListingId = table.Column<string>(type: "nvarchar(120)", maxLength: 120, nullable: false)
                },
                constraints: table =>
                {
                    table.PrimaryKey("PK_JobSearchListing", x => new { x.QueryKey, x.ListingId });
                    table.ForeignKey(
                        name: "FK_JobSearchListing_JobSearchResult_QueryKey",
                        column: x => x.QueryKey,
                        principalTable: "JobSearchResult",
                        principalColumn: "QueryKey",
                        onDelete: ReferentialAction.Cascade);
                });

            migrationBuilder.CreateIndex(
                name: "IX_JobSearchListing_ListingId",
                table: "JobSearchListing",
                column: "ListingId");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropTable(
                name: "JobSearchListing");
        }
    }
}
