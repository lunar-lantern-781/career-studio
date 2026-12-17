# Sprint 05 goal (owner-approved 2026-12-16): AI search with vectors

1. **Semantic job search:** Find jobs ranked by meaning and by fit to the whole profile (experience, projects, skills), not only exact skill words.
2. **"Jobs like this one"** on a job's page and the listing page.

**How (proposed):**
- SQL Server 2025's built-in VECTOR type and VECTOR_DISTANCE; no new service or container.
- OpenAI small embedding model, about $0.02 per million tokens, cached per listing and profile version.
- The privacy draft gets one line about embeddings.

**Check first:**
- VECTOR support in the Express edition used by the home server;
- index options;
- embedding refresh when the profile changes;
- cost under the $10/month cap.

Also carried here: the UX exceptions renewed to sprint-05.
