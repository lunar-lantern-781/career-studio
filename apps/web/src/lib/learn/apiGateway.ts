/**
 * The API gateway simulation: one request, checked in the order a gateway checks it. Authentication first,
 * then the rate limit, then routing to the service behind the chosen endpoint. Pure and deterministic.
 *
 * Simplifications, said on the page too: the limit is one fixed number, where real throttling usually allows
 * short bursts; and a forwarded request always comes back 200, where a real backend may answer otherwise.
 */
export const RATE_LIMIT = 100;
export const RATE_RANGE = { min: 10, max: 200, step: 10 } as const;

export const ENDPOINTS = [
  { value: "users", label: "Users", request: "GET /api/users/42", service: "Users service" },
  { value: "orders", label: "Orders", request: "POST /api/orders", service: "Orders service" },
  { value: "products", label: "Products", request: "GET /api/products", service: "Products service" },
] as const;
export type Endpoint = (typeof ENDPOINTS)[number]["value"];

export interface GatewayInput {
  endpoint: Endpoint;
  validToken: boolean;
  /** Requests a second from this client. */
  rate: number;
}

export interface GatewayResult {
  status: 200 | 401 | 429;
  statusText: "OK" | "Unauthorized" | "Too Many Requests";
  auth: "passed" | "failed";
  /** Not checked when authentication failed: the gateway had already turned the request away. */
  limit: "ok" | "exceeded" | "not_checked";
  /** The service the request reached; null when the gateway blocked it. */
  forwardedTo: Endpoint | null;
  explanation: string;
}

export function evaluate(input: GatewayInput): GatewayResult {
  const service = ENDPOINTS.find((e) => e.value === input.endpoint)!.service;
  if (!input.validToken)
    return {
      status: 401, statusText: "Unauthorized", auth: "failed", limit: "not_checked", forwardedTo: null,
      explanation: "The token is missing or not valid, so the gateway answers 401 itself. No service is called, and the rate limit is not even looked at.",
    };
  if (input.rate > RATE_LIMIT)
    return {
      status: 429, statusText: "Too Many Requests", auth: "passed", limit: "exceeded", forwardedTo: null,
      explanation: `The caller is known, but ${input.rate} requests a second is over the limit of ${RATE_LIMIT}. The gateway answers 429 and the services behind it never see the extra load.`,
    };
  return {
    status: 200, statusText: "OK", auth: "passed", limit: "ok", forwardedTo: input.endpoint,
    explanation: `The token is valid and ${input.rate} requests a second is within the limit of ${RATE_LIMIT}, so the gateway forwards the request to the ${service} and passes its answer back.`,
  };
}
