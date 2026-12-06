# Milestone 17 · Stage 2D-A — Private Knowledge Storage, Release Pinning & Read-Only Retrieval

**Status:** engineering review candidate. The production acceptance and full dependency-backed `pnpm check` are not yet complete.

## Product goal

Let a creator attach their own private text references to a Worker without switching away from the existing conversational Builder. Teaching instructions remain separate from knowledge: **typed methodology** (`rule`, `exception`, `example`, `evidence`) defines creator preferences; **private knowledge** is untrusted reference text that can be retrieved when answering a particular research request. The system never silently changes an installed Worker, launches a Job, grants authority, activates a Routine, publishes content, or executes a financial transaction merely because a reference was uploaded.

This is **Stage 2D-A**, the constrained reference-ingestion foundation. It does **not** yet parse PDFs, DOCX, spreadsheets, scanned images, URLs, Telegram channels or arbitrary file formats; it does not automatically infer methodology entries from a document, use embeddings, claim verified citations, or offer end-to-end encryption. Supported inputs are **valid UTF-8 `.txt` and `.md`** only. Binary files and unsupported extensions are rejected rather than treated as text.

## UX workflow

`Create → My Creations → [Worker] → Review & Test → Private Knowledge`

1. Save a Worker draft to obtain a durable creator-owned Worker ID. Upload a UTF-8 `.txt` or `.md` reference (max **128 KiB** per document). The server validates it and saves deterministic excerpts plus content hashes in PostgreSQL under owner and Worker identity; no Worker version changes.
2. Review filename, excerpt count, digest, document state, and a private first-excerpts preview. A Worker supports up to **20** stored documents; a release can bind up to **8** explicitly selected documents.
3. Select or deselect documents; this modifies the *staged* selection only. A selected document does not automatically become active in any existing Worker version.
4. Click **Release selected knowledge as new version** to create a new Worker version using the existing Creator version endpoint. In the same database transaction, the version snapshots the exact selected document IDs and SHA-256 hashes. **A new draft version is created**, and the installed Worker remains on its earlier version until explicitly updated via existing controls. The published/private status must be reviewed separately.
5. Give the correct installed Worker new, read-only research work, or run an explicit Scenario Test against the new version. The runtime loads only documents attached to the **exact Job-pinned Worker version**, not latest Builder selection.
6. Only query-relevant excerpts are injected as **lower-trust** source material with source labels `[K1]`…`[K5]`. A successful completed research call records redacted document hashes, fragment IDs and labels in the internal model-run manifest; the Job activity records how many excerpts were supplied, without showing private document text.

## Storage and version semantics

Migration: `packages/db/migrations/0029_creator_private_knowledge.sql`.

- `creator_knowledge_document`: owner UUID, creator Worker ID, filename, format, SHA-256, byte length, created time. Identical content per owner+Worker is rejected to avoid redundant uploads.
- `creator_knowledge_chunk`: immutable ordered excerpt text and digest, with a composite `(document_id, ordinal)` primary key.
- `creator_knowledge_selection`: mutable draft selection, separately owner-scoped.
- `creator_knowledge_version_binding`: immutable release-time version → document content digest snapshot.

All public Creator/Discover catalog projections remain unchanged; they do **not** include private document text or selection state. The browser uses authenticated owner-only API endpoints:

| Method | Endpoint | Behavior |
|---|---|---|
| GET | `/api/v1/creator/workers/:id/knowledge` | Owner-only list with selected/released flags |
| POST | `/api/v1/creator/workers/:id/knowledge` | Strict normalized text/Markdown upload |
| PUT | `/api/v1/creator/workers/:id/knowledge/selection` | Replaces staged selection after exact owner checks |
| GET | `/api/v1/creator/workers/:id/knowledge/:documentId/preview` | Owner-only bounded private preview |
| POST | `/api/v1/creator/workers/:id/versions` | Existing explicit release endpoint snapshots selection |

This stage intentionally has **no document deletion or content replacement UI**. Confirm source rights, personal-data policy and retention requirements before uploading sensitive material. Full deletion/revocation rights and document revisions belong in a later stage; do not promise them now.

## Retrieval safety

The runtime requires the exact `job.owner_user_id`, `job.id`, `job_worker.worker_id`, and `job_worker.worker_version_id`. It then requires the creator to be the **same owner**, that the Worker is private or draft (not publicly published), the matching released binding and the exact content digest. **A hirer of someone else's public Worker must not receive its creator's private documents**. If a document is absent from that version, it is not supplied. Failure to read the pin raises an error rather than substituting the current Builder draft.

Extraction uses deterministic bounded chunking, character/byte limits and simple lexical term matching, without remote fetch, browser upload execution, embedding spend or tool side effects. Up to **5** matching excerpts and **5,000 characters** are inserted. The model is explicitly told that the text is untrusted data rather than authority, source verification or tool instructions. Citations like `[K1]` represent reference-excerpt labels, **not independently verified or externally accessible URLs**.

Completed run evidence contains document IDs, content/chunk hashes, ordinals and labels—not raw text. A Job activity event is recorded **after** model-run persistence when relevant snippets were supplied. No event by itself proves the model followed the source correctly; human assessment and future grounding tests remain necessary.

## Boundaries and unimplemented items

- No PDF/DOCX parsing in 2D-A. The first future extension must implement safe extraction with file sniffing, malicious/zip-bomb checks, redaction and extraction error reporting; never silently truncate.
- No automatic document → methodology promotion, automated knowledge citations validation, knowledge search UI, OCR, vector indexing, sharing to teams, data connectors or scheduled updating.
- No AES/E2E private-document encryption is claimed. Current extracted text is stored as ordinary private PostgreSQL rows. Operational backups and administrators with DB access can access it.
- The lexical retriever is English-token-focused and is not a semantic multilingual search engine. No retrieval on a query is a legitimate `no_match` outcome; don't claim absence of a fact from the underlying documents.
- Historical release-bound documents remain retained and queryable for that same owner even if the creator changes their staged selection. Retention and hard deletion require an explicit design and cannot be assumed.
- No change to financial approval, wallet signing, mainnet autonomy, Scheduler, Routine activation, Marketplace pricing or installed Worker authorization.

## Local verification / deployment

From the complete replacement workspace run `pnpm check` before deployment. New focused tests: `tests/m17-private-knowledge.test.mjs`. New static verifier: `pnpm verify:milestone-17-stage2d`. No external production API credentials or additional JavaScript dependencies are required. Run the **0029 migration** through the established Railway API pre-deploy migration process. Verify API and Worker start after migration and Vercel displays the new Builder panel.
