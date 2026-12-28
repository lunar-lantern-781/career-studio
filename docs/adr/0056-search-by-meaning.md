# 0056. Search by meaning over employers' jobs

Status: Accepted (2026-12-27)

## Context
The search over jobs read from employers' boards (ADR 0048, 0050) matches words in the title. "Backend Engineer" misses "Server-side Developer". The owner approved up to $1 a month of OpenAI use to improve this.

## Decision
1. **Embeddings** from OpenAI `text-embedding-3-small`, shortened to 512 numbers if the service allows it (checked with a real call before the migration is written; otherwise the size it returns).
2. **Storage** in a table of its own, `JobEmbeddings` (job id as key, `vector`, content hash, model, time), so ordinary reads of `InventoryJobs` never carry it. Deleted with the job, or when the job closes. SQL Server 2025's native type through EF Core 10's `SqlVector<float>`: no new service.
3. **Exact comparison** (`VECTOR_DISTANCE`, cosine). No vector index: that needs a preview setting, and exact is fast enough at this size (20,000 rows in about 70 ms on the development server).
4. **Filling** by a background worker in small batches, for active jobs whose text hash or model differs. A job's text is its title, department and description, cut to a fixed length. It is never sent twice unchanged.
5. **Combining.** The word search stays as it is. Jobs close in meaning are added under the same filters (country, enabled employer, place, remote, date, kind) and marked as found by meaning. No percentage is shown. The closeness limit comes from the quality test, not from a guess.
6. **Search words** are embedded once and the result kept for a while, keyed by a hash of the words.
7. **Money.** Tokens are counted per month in the database and reserved before a call, like the paid searches. The cap is in configuration ($1). At the cap, with no key, on an error or after a short timeout, the word search answers alone.
8. **Off by default** (`JobSemantic:Enabled=false`), on in development, so it can be released before it is switched on. The privacy page changes first.
9. **Visitors** keep the word search.

## Consequences
- Tests use a stand-in embedder; no test calls OpenAI.
- Changing model means filling again (about $0.50).
- On Express the buffer pool is 1,410 MB; the vectors are about 30 MB. The timing is to be repeated there.
