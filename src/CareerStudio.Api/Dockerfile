# The Career Studio API (.NET 10). Build from the repository root:
#   docker build -f src/CareerStudio.Api/Dockerfile .
FROM mcr.microsoft.com/dotnet/sdk:10.0 AS build
WORKDIR /src
COPY global.json Directory.Build.props Directory.Packages.props ./
COPY src ./src
RUN dotnet publish src/CareerStudio.Api/CareerStudio.Api.csproj -c Release -o /app --nologo

FROM mcr.microsoft.com/dotnet/aspnet:10.0
WORKDIR /app
COPY --from=build /app .
ENV ASPNETCORE_URLS=http://+:8080 \
    ASPNETCORE_ENVIRONMENT=Production \
    DOTNET_gcServer=0
EXPOSE 8080
# Where files are kept when a volume is mounted for them (Storage__RootPath=/data). The folder belongs to the
# user the application runs as, so a new volume mounted here can be written to.
RUN mkdir -p /data && chown $APP_UID /data
# Non-root user provided by the .NET images.
USER $APP_UID
ENTRYPOINT ["dotnet", "CareerStudio.Api.dll"]
