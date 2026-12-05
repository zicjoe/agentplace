# AgentPlace M17 Stage 2B — Structured Expertise Foundation

**Release:** v0.17.0 · Stage 2B (capture, persistence, and revisions)
**Status:** Review candidate; requires `pnpm check` and production acceptance.
**Dependencies:** Stage 2A.1 deployed; existing migrations through `0026` applied.
**Database:** **No new migration**. Reuses owner-scoped `creator_builder_session` JSONB, immutable `creator_builder_revision`, and `creator_builder_turn` records.

## Product contract

A creator can continue one Worker conversation and teach a method over many turns. Builder may extract four typed kinds of private creator expertise:

| Kind | Example | Meaning |
|---|---|---|
| Decision rule | "If verified liquidation distance is below 3%, raise a critical alert." | Creator's proposed judgment rule; not deterministic policy. |
| Exception | "Do not infer a market-wide depeg from one illiquid pool." | Condition limiting a rule. |
| Evidence requirement | "Require two independent sources and timestamps." | Creator's evidence preferences. |
| Example | "In this hypothetical case, report high risk because ..." | Creator-provided illustrative case, not measured market data. |

Each entry has a stable ID, kind, normalized text, first-entry source (`conversation` or backfilled `legacy`) and an item revision. Older `method[]` entries are backfilled **only when a methodology edit occurs**; previous Worker draft snapshots are not destructively migrated. Existing Agent Builder conversation and draft continue to use the same owner-scoped session and version history.

## What is implemented

1. **Typed expertise operations:** `ADD_EXPERTISE_ENTRY`, `UPDATE_EXPERTISE_ENTRY`, `REMOVE_EXPERTISE_ENTRY`. Legacy `ADD_METHOD_RULE`, `SET_METHOD_RULES`, `REMOVE_METHOD_RULE` remain compatible. The Model Gateway must propose operations; the trusted Creator SDK validates all changes.
2. **Additive, non-destructive template merge:** `SET_METHOD_RULES` extends existing methods instead of silently replacing them. Exact target/ID is required for removing or updating a typed entry. A missing ID is rejected rather than guessed.
3. **Bounded writes, no silent loss:** Currently at most 64 methodology entries of 1,000 characters each, including any category prefix. The 8,000-character per-chat-turn bound remains; every rejected excess entry has an explicit reason. Longer private-source ingestion is planned separately.
4. **Durable revision lineage:** Existing immutable `creator_builder_revision` records snapshot each accepted draft change. A private owner-scoped `GET /api/v1/creator/workers/:workerId/expertise-history` returns recent revision numbers, parent identifiers, creation times, and counts (not raw private source text). Previous entries are retained in revision snapshots. The UI displays latest saved entry types and recent revision summaries; ask Builder to edit/undo an entry.
5. **Cross-tab edit protection:** The web client sends its last known active revision during autosave; the API rejects stale saves with 409 instead of overwriting later versions. The Builder turn transaction verifies the persisted draft still matches the input that the model interpreted; stale outputs do not apply. On conflict, the previously submitted text remains available, but the user must reopen the latest draft before retrying.
6. **Version export:** When the creator explicitly creates a new Worker version, the typed expertise is included in server-side `worker_version.instructions.expertise` alongside the existing `instructions.method` projection. Releasing a new version remains separate from Builder drafting. Installed versions are not silently upgraded.
7. **Safety unchanged:** Creator expertise is *not* wallet authority, executable code, deterministic financial policy, a source of market measurements, or a reason to bypass the Router, trusted evidence, approval, limits, or mainnet gates. Chat interpretation cannot test, install, or publish automatically.

## Important limitations — do not overstate capability

- **Structured persistence is now implemented. Deterministic evaluation of numerical rules is not.** The current Worker runtime must still be audited and enhanced before claiming that all saved typed expertise influences each live Job. Stored rules are not proof of execution fidelity.
- Uploads of PDF/DOCX/Markdown/CSV, long private-source storage, retrieval/citation, document-based versioning, conflict review, and dedicated human approval of every rule are **not part of this release**. These belong to later Stage 2B/2C iterations.
- The 64-entry/1,000-character limit is a temporary bounded Creator Job Contract limit, **not** a claimed universal or permanent knowledge quota. Do not silently truncate content that exceeds it.
- A rule marked `source: conversation` indicates how it entered the Builder draft, **not** that its evidence or creator ownership has been externally verified.
- Revision history is read-only in this release. The existing explicit Undo action can revert the most recent Builder revision, but arbitrary history restoration is not yet exposed.
- Published Worker versions are still released only through existing explicit Creator UI controls. No Agent Account or financial-execution boundary changes.

## Implementation map

- `packages/creator-sdk/src/index.ts` — typed entry contract, backfill, no silent removal and capacity validation.
- `apps/api/src/server.ts` — typed model operations, prompt, authenticated history read, 409 concurrency response, revision information.
- `packages/marketplace/src/index.ts` — JSONB snapshots, owner-scoped history, optimistic autosave, immutable revisions, released-version serialization.
- `apps/web/src/state/types.ts`, `apps/web/src/platform/creatorApi.ts` — typed draft transport and revision token.
- `apps/web/src/components/AgentBuilder.tsx` — private typed expertise and history in the existing right panel; all input remains in the single conversation.
- `tests/m17-structured-expertise.test.mjs` — typing, id stability, no overwrite, safety, bounds, durability and concurrency contracts.

## Deployment

Use the complete replacement ZIP with `Expand-Archive -Force` into your clean `C:\dev\AgentPlace` source folder. Run `pnpm check`, then commit and push only if it passes. Standard Vercel and Railway deployment; no manual database migration, Scheduler or wallet config changes required.
