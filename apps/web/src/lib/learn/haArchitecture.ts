/**
 * The highly available web application simulation: traffic spread over instances in two availability zones
 * behind a load balancer, with Auto Scaling replacing an instance that fails. Pure and deterministic.
 *
 * Simplifications, said on the page too: traffic is split evenly and at once, where real health checks and
 * scaling take time; and the standby database only takes over on failure, it does not serve reads.
 */
export const TRAFFIC_RANGE = { min: 100, max: 600, step: 50 } as const;
/** What one instance serves comfortably in this model. Past it, requests slow down or fail. */
export const INSTANCE_CAPACITY = 300;
/** Auto Scaling keeps at least this many healthy instances, one in each zone. */
export const DESIRED_INSTANCES = 2;

export interface HaInput {
  /** Requests a second arriving from users. */
  traffic: number;
  /** The instance in availability zone A has failed its health checks. */
  instanceFailed: boolean;
  autoScaling: boolean;
}

export type InstanceState = "healthy" | "unhealthy" | "overloaded" | "standby";

export interface Instance {
  id: "a" | "b" | "scaled";
  name: string;
  zone: string;
  state: InstanceState;
  /** Requests a second it is serving; 0 when it serves none. */
  load: number;
}

export interface HaResult {
  instances: Instance[];
  healthy: number;
  /** Requests a second for each instance that is serving. */
  average: number;
  overloaded: boolean;
  explanation: string;
}

export function evaluate(input: HaInput): HaResult {
  const serving: Instance["id"][] = input.instanceFailed ? ["b"] : ["a", "b"];
  // Auto Scaling launches what is missing: a replacement for a failed instance, or more for traffic one cannot carry.
  const wanted = Math.max(DESIRED_INSTANCES, Math.ceil(input.traffic / INSTANCE_CAPACITY));
  const scaledOut = input.autoScaling && serving.length < wanted;
  if (scaledOut) serving.push("scaled");

  const each = Math.round(input.traffic / serving.length);
  const overloaded = each > INSTANCE_CAPACITY;
  const state = (id: Instance["id"]): InstanceState =>
    id === "a" && input.instanceFailed ? "unhealthy" : !serving.includes(id) ? "standby" : overloaded ? "overloaded" : "healthy";
  const instances: Instance[] = [
    { id: "a", name: "EC2 A", zone: "Availability zone A", state: state("a"), load: serving.includes("a") ? each : 0 },
    { id: "b", name: "EC2 B", zone: "Availability zone B", state: state("b"), load: each },
    { id: "scaled", name: "Auto Scaling", zone: scaledOut ? "Launched in zone A" : "Standby capacity", state: state("scaled"), load: scaledOut ? each : 0 },
  ];

  const explanation = !input.instanceFailed
    ? `Both instances pass their health checks, so the load balancer splits ${input.traffic} requests a second evenly: ${each} each. Auto Scaling has nothing to do.`
    : scaledOut
      ? `EC2 A fails its health checks, so the load balancer stops sending to it. Auto Scaling sees one healthy instance where it wants ${wanted} and launches a replacement; the two share ${input.traffic} requests a second, ${each} each.`
      : overloaded
        ? `EC2 A fails its health checks and nothing replaces it, so EC2 B takes all ${input.traffic} requests a second. That is more than the ${INSTANCE_CAPACITY} it can serve well: users see slow answers and errors. Turn Auto Scaling on to see the difference.`
        : `EC2 A fails its health checks and nothing replaces it, so EC2 B takes all ${input.traffic} requests a second. It copes at this level, but there is no spare: one more failure and the application is down.`;

  return { instances, healthy: serving.length, average: each, overloaded, explanation };
}
