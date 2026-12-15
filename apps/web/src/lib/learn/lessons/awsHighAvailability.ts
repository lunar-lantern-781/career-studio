import type { Lesson } from "../types";

export const awsHighAvailability: Lesson = {
  slug: "aws-highly-available-web-app",
  title: "AWS highly available web application",
  category: "aws",
  summary: "Two availability zones, a load balancer, Auto Scaling, a cache and a standby database: what each is for, and what happens when an instance fails.",
  minutes: 45,
  problem: [
    "A web application on one EC2 instance stops when that instance stops, and instances do stop: hardware fails, a deployment goes wrong, a whole data center loses power. If the database is on the same machine, the data goes with it.",
    "The business question is how long the application may be down and how much data may be lost. For most products the honest answers are minutes and none, which one machine in one building cannot give.",
  ],
  explanation: [
    "An AWS region is made of availability zones: separate groups of data centers with their own power and network, close enough to act as one network. The design is to run a copy of everything that matters in at least two zones, so that losing one zone, or one machine, leaves the application running.",
    "An Application Load Balancer spreads requests over instances in both zones and stops sending to any that fail its health checks. An Auto Scaling group keeps the number of healthy instances at what you asked for: when one fails it launches a replacement, and when traffic grows it adds more.",
    "The database runs as a primary in one zone with a standby in another that receives every write as it happens (RDS Multi-AZ). If the primary is lost, the standby is promoted and the application reconnects to the same address. Sessions and cached results go in ElastiCache, shared by all instances, so that it does not matter which instance answers.",
  ],
  components: [
    { name: "Route 53 and CloudFront", role: "DNS gives users the application's address; the CDN serves static files from locations near them and takes that load off the instances." },
    { name: "Application Load Balancer", role: "Receives requests in both zones, health-checks the instances, and sends traffic only to healthy ones." },
    { name: "EC2 instances in two zones", role: "Identical copies of the application, one or more in each availability zone." },
    { name: "Auto Scaling group", role: "Keeps the wanted number of healthy instances: replaces failed ones and adds capacity when traffic grows." },
    { name: "ElastiCache", role: "Shared cache and session store, so instances hold no state of their own." },
    { name: "RDS primary and standby", role: "The primary takes all reads and writes; the standby in the other zone is kept in step and takes over if the primary fails." },
  ],
  workflow: [
    "The user's browser resolves the name through Route 53; static files come from CloudFront.",
    "A request for the application reaches the Application Load Balancer.",
    "The load balancer picks a healthy instance in either zone.",
    "The instance reads the session and any cached result from ElastiCache, and reads or writes the RDS primary.",
    "RDS copies each write to the standby in the other zone before confirming it.",
    "The answer goes back through the load balancer to the user.",
  ],
  simulation: "ha_architecture",
  experiments: [
    { try: "Leave everything as it opens: 100 requests a second, no failure.", notice: "Each instance serves 50. Auto Scaling is idle: the two healthy instances it wants are there." },
    { try: "Raise the traffic to 600.", notice: "Each instance serves 300, which is all one can do well in this model. There is no spare capacity left." },
    { try: "At 600, fail the instance in zone A with Auto Scaling on.", notice: "EC2 A turns unhealthy and gets nothing. Auto Scaling launches a replacement, and the two healthy instances serve 300 each. Users notice little." },
    { try: "Now turn Auto Scaling off.", notice: "EC2 B is alone with 600 requests a second, twice what it can serve well. This is the outage the design exists to prevent." },
    { try: "Keep Auto Scaling off and lower the traffic to 300 or less.", notice: "EC2 B copes, but with nothing in reserve. The application is up and one failure from being down." },
  ],
  simplifications: [
    "Traffic is split evenly and the picture changes at once. Real health checks take several failed probes to act, and a new instance needs minutes to launch and warm up, so there is a period of reduced capacity.",
    "One instance's capacity is a fixed 300 requests a second. Real capacity depends on the work each request does and is found by load testing.",
    "The standby database is for failover only. It does not serve reads; that would be a read replica, a different feature.",
    "The cache and the database are drawn but not simulated. Their own failure modes are separate lessons.",
  ],
  handsOn: {
    goal: "Deploy a small .NET API on two EC2 instances in two availability zones behind an Application Load Balancer with an Auto Scaling group, break one instance, and watch it be replaced. This uses real AWS resources that cost money while they exist.",
    steps: [
      "Before you start: set a billing alarm or a budget in the AWS console. A load balancer costs roughly two to three cents an hour plus traffic, even when idle; NAT gateways and RDS cost more and are left out of this exercise on purpose.",
      "Use the default VPC, which has a public subnet in each availability zone. Create a security group for the load balancer allowing HTTP from anywhere, and one for instances allowing HTTP only from the load balancer's security group.",
      "Create a launch template: Amazon Linux 2023, t3.micro, the instance security group, and the user data below, which installs the .NET runtime and starts an API that reports its own instance id and zone.",
      "Create a target group (HTTP, port 80, health check path /health) and an Application Load Balancer in two subnets in different zones, forwarding to that target group.",
      "Create an Auto Scaling group from the launch template across the same two subnets: desired 2, minimum 2, maximum 4, attached to the target group, with ELB health checks turned on.",
      "Open the load balancer's DNS name several times: the instance id and zone alternate.",
      "Terminate one instance in the console. Keep refreshing: answers come only from the other; within a few minutes a new instance appears in the target group and answers again.",
      "Optional: add a target tracking policy at 50 percent average CPU and generate load to watch it scale out.",
    ],
    code: {
      language: "bash",
      caption: "User data for the launch template: a minimal API that says which instance and zone answered",
      text: `#!/bin/bash
dnf install -y aspnetcore-runtime-8.0 dotnet-sdk-8.0
TOKEN=$(curl -s -X PUT http://169.254.169.254/latest/api/token -H "X-aws-ec2-metadata-token-ttl-seconds: 300")
ID=$(curl -s -H "X-aws-ec2-metadata-token: $TOKEN" http://169.254.169.254/latest/meta-data/instance-id)
AZ=$(curl -s -H "X-aws-ec2-metadata-token: $TOKEN" http://169.254.169.254/latest/meta-data/placement/availability-zone)
mkdir -p /opt/api && cd /opt/api
export DOTNET_CLI_HOME=/root
dotnet new web --force
cat > Program.cs <<CODE
var app = WebApplication.CreateBuilder(args).Build();
app.MapGet("/", () => "Answered by $ID in $AZ");
app.MapGet("/health", () => Results.Ok());
app.Run("http://0.0.0.0:80");
CODE
nohup dotnet run -c Release > /var/log/api.log 2>&1 &`,
    },
    cleanup: [
      "Delete the Auto Scaling group first (this terminates its instances; if you terminate instances by hand it will launch new ones).",
      "Delete the load balancer, then the target group.",
      "Delete the launch template and the two security groups.",
      "Check the EC2 console for the region you used: no running instances, no load balancers, no unattached volumes. Check the billing page the next day.",
    ],
  },
  failures: [
    {
      scenario: "An instance fails",
      symptom: "A brief rise in errors, then normal service on fewer instances; a new instance joins minutes later.",
      recovery: "Nothing by hand if health checks and Auto Scaling are set up. Afterwards read why it failed. Run enough instances that losing one still leaves capacity for the traffic.",
    },
    {
      scenario: "A whole availability zone is lost",
      symptom: "Half the instances and possibly the database primary disappear at once.",
      recovery: "The load balancer uses the other zone, Auto Scaling launches replacements there, and RDS promotes the standby (typically one to two minutes during which writes fail). Applications must retry database connections rather than give up.",
    },
    {
      scenario: "Auto Scaling keeps replacing instances that never become healthy",
      symptom: "Instances launch, fail health checks, are terminated, and it repeats; the bill grows and capacity never does.",
      recovery: "A bad release or launch template. Suspend the group's processes, fix or roll back the template, and give instances a health check grace period long enough to start.",
    },
    {
      scenario: "The instances are fine but every request is slow",
      symptom: "More instances are added and it gets no better, or worse.",
      recovery: "The limit is behind them: the database is out of connections or CPU, or the cache is down and everything falls through to the database. Scale or fix the shared tier; adding web instances only adds more connections to it.",
    },
  ],
  tradeoffs: [
    { point: "It costs about twice as much to idle", detail: "Two of everything, a load balancer, and a Multi-AZ database roughly double the bill of a single instance before any traffic. That is the price of surviving a failure." },
    { point: "Multi-AZ is not multi-region", detail: "It survives a data center, not a regional outage or a bad deployment to both zones. Multi-region is far more complex and worth it only for a recovery time of minutes at global scale." },
    { point: "Standby or read replica", detail: "A standby gives failover and no extra read capacity. A read replica gives read capacity and, being asynchronous, can lose the last writes if promoted. Many systems use both." },
    { point: "Instances, containers or serverless", detail: "The same shape (several zones, a load balancer, managed data) holds for ECS, EKS and Lambda. Lambda and Fargate remove instance management and bill per use, which is cheaper at low or spiky traffic and dearer at steady high traffic." },
    { point: "When you do not need it", detail: "An internal tool, a prototype, or anything whose users accept an hour's outage. Automated backups and a rehearsed restore may be the right answer at a fraction of the cost." },
  ],
  quiz: [
    {
      question: "Why are the instances placed in two availability zones and not two in the same zone?",
      options: ["It makes requests faster", "It is cheaper", "A failure of one zone's power or network then leaves the application running", "Auto Scaling requires it"],
      answer: 2,
      why: "Two instances in one zone survive a machine failing but not the zone. Zones are separate facilities, so spreading across them survives a data center outage.",
    },
    {
      question: "An instance fails its health checks. What does the load balancer do, and what does Auto Scaling do?",
      options: [
        "The load balancer restarts it; Auto Scaling does nothing",
        "The load balancer stops sending it requests; Auto Scaling launches a replacement",
        "The load balancer launches a replacement; Auto Scaling stops sending it requests",
        "Both wait for an operator",
      ],
      answer: 1,
      why: "They have different jobs. The load balancer only routes around the failure; the Auto Scaling group restores the number of healthy instances.",
    },
    {
      question: "What is the RDS standby in the other zone for?",
      options: ["Taking over as primary if the primary fails", "Serving read queries to spread load", "Storing backups", "Caching query results"],
      answer: 0,
      why: "A Multi-AZ standby is kept in step for failover and does not serve traffic. Spreading reads is what read replicas are for.",
    },
    {
      question: "Why keep sessions in ElastiCache rather than in each instance's memory?",
      options: ["Memory on EC2 is not persistent across requests", "So any instance can serve any user, and a replaced instance does not log users out", "ElastiCache encrypts them", "The load balancer requires it"],
      answer: 1,
      why: "Instances come and go. State kept in one instance is lost with it and is invisible to the others; a shared store makes the instances interchangeable.",
    },
  ],
  interview: [
    {
      question: "Design a highly available web application on AWS for a few thousand users. What do you run, and what fails over to what?",
      covers: [
        "At least two availability zones; instances or containers in each behind an Application Load Balancer.",
        "An Auto Scaling group with health checks to replace failures and follow load.",
        "RDS Multi-AZ for the database; state out of the instances into ElastiCache or the database.",
        "Static content through CloudFront and S3.",
        "What each failure looks like (instance, zone, database) and the recovery time for each.",
      ],
    },
    {
      question: "What are RTO and RPO, and how do they shape this design?",
      covers: [
        "RTO is how long you may be down; RPO is how much data you may lose, measured in time.",
        "Synchronous standby gives an RPO near zero and an RTO of a minute or two.",
        "Backups alone give an RPO of hours and an RTO of however long a restore takes.",
        "Tighter targets cost more; the business decides them, not the engineer.",
      ],
    },
    {
      question: "Traffic doubles in ten minutes. What happens in this architecture and where might it still break?",
      covers: [
        "Auto Scaling adds instances, but launching takes minutes: keep headroom or scale on a leading signal.",
        "The database does not scale out with the web tier; connections and CPU there are the usual limit.",
        "Caching and a CDN absorb read traffic; queues absorb writes that can wait.",
        "Load test to find the real limit before the day it matters.",
      ],
    },
  ],
};
