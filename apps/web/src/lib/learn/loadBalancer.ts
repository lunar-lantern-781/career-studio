/**
 * The load balancing playground's engine: requests are sent one at a time and the chosen algorithm picks a
 * healthy server. Pure and deterministic, so the same clicks always give the same picture and it can be
 * replayed and reset without anything else being involved.
 *
 * Simplifications, said on the page too: "weighted" is a fixed 3:2:1 cycle, and "least assigned" counts
 * requests ever assigned, not connections still open as real least-connections routing does.
 */
export type Algorithm = "round_robin" | "weighted" | "least_assigned";

export const ALGORITHMS: { value: Algorithm; label: string; explains: string }[] = [
  { value: "round_robin", label: "Round robin", explains: "Each healthy server takes a request in turn." },
  { value: "weighted", label: "Weighted 3:2:1", explains: "Out of every six requests, Server 1 takes three, Server 2 two and Server 3 one." },
  { value: "least_assigned", label: "Least assigned", explains: "The healthy server that has been given the fewest requests takes the next one." },
];

export interface Server {
  id: number;
  healthy: boolean;
  assigned: number;
}

export interface BalancerState {
  algorithm: Algorithm;
  servers: Server[];
  /** Requests sent, whether or not a server could take them. */
  total: number;
  /** Requests that found no healthy server. */
  dropped: number;
  /** Where the turn-taking algorithms are in their cycle. */
  cursor: number;
  /** The server that took the last request; null before the first, or when it was dropped. */
  last: number | null;
}

/** One turn each, and three, two and one turns in six. */
const CYCLES: Record<Exclude<Algorithm, "least_assigned">, number[]> = {
  round_robin: [1, 2, 3],
  weighted: [1, 1, 1, 2, 2, 3],
};

export const initialBalancer = (algorithm: Algorithm = "round_robin"): BalancerState => ({
  algorithm,
  servers: [1, 2, 3].map((id) => ({ id, healthy: true, assigned: 0 })),
  total: 0,
  dropped: 0,
  cursor: 0,
  last: null,
});

/** The server the next request would go to, and where the cycle would be afterwards; null when none is healthy. */
export function pick(state: BalancerState): { id: number; cursor: number } | null {
  const healthy = state.servers.filter((s) => s.healthy);
  if (healthy.length === 0) return null;
  if (state.algorithm === "least_assigned") {
    const least = healthy.reduce((best, s) => (s.assigned < best.assigned ? s : best));
    return { id: least.id, cursor: state.cursor };
  }
  // The cycle moves on past a turn that belongs to an unhealthy server: its turn goes to the next in line.
  const cycle = CYCLES[state.algorithm];
  for (let step = 0; step < cycle.length; step++) {
    const at = (state.cursor + step) % cycle.length;
    const id = cycle[at]!;
    if (healthy.some((s) => s.id === id)) return { id, cursor: (at + 1) % cycle.length };
  }
  return null;
}

export function send(state: BalancerState): BalancerState {
  const chosen = pick(state);
  if (!chosen) return { ...state, total: state.total + 1, dropped: state.dropped + 1, last: null };
  return {
    ...state,
    total: state.total + 1,
    cursor: chosen.cursor,
    last: chosen.id,
    servers: state.servers.map((s) => (s.id === chosen.id ? { ...s, assigned: s.assigned + 1 } : s)),
  };
}

/** A server fails its health checks, or passes them again. What it was already given stays counted. */
export const toggleHealth = (state: BalancerState, id: number): BalancerState => ({
  ...state,
  servers: state.servers.map((s) => (s.id === id ? { ...s, healthy: !s.healthy } : s)),
});

/** Changing the algorithm starts its cycle from the beginning; the counts so far are kept to compare. */
export const setAlgorithm = (state: BalancerState, algorithm: Algorithm): BalancerState => ({ ...state, algorithm, cursor: 0 });

/** Clears the counters and makes every server healthy again, keeping the algorithm chosen. */
export const reset = (state: BalancerState): BalancerState => initialBalancer(state.algorithm);

export const healthyCount = (state: BalancerState) => state.servers.filter((s) => s.healthy).length;
