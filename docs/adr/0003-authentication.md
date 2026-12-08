# ADR 0003 — Local single-user authentication for V1

Status: accepted · 2026-11-30 · sign-in added by ADR 0023 (2026-12-02); this mode remains for single-person copies

## Context
The spec allows local single-user authentication for development and requires real
authentication/authorization before any internet deployment.

## Decision
- An ASP.NET Core authentication scheme `LocalSingleUser` authenticates every request as one seeded
  user (`local:default`). It is selected by `Auth:Mode=LocalSingleUser`.
- **Fail closed**: the API throws at startup if that mode is configured outside the `Development`
  environment, unless `Auth:AllowLocalSingleUserOutsideDevelopment=true` is set explicitly.
- All application code depends on `ICurrentUser` only, and every query is owner-scoped, so adding a
  real scheme (cookie or OIDC bearer) is a registration change, not a redesign. Integration tests
  swap in a header-driven test scheme to prove cross-user isolation.
- Because there is no credential to steal but also none to check, browser-side abuse is limited by:
  binding dev servers to loopback, an empty-by-default CORS allowlist (the web app reaches the API
  through a same-origin Next.js rewrite), and a required custom header on unsafe methods, which
  forces a CORS preflight for any cross-site caller.

## Consequences
No sign-in screen in V1. Not safe to expose beyond localhost until a real scheme is configured.
