// Export worker host. The export queue processor arrives in Milestone 3.
var builder = Host.CreateApplicationBuilder(args);
var host = builder.Build();
host.Run();
