# M17 Stage 2A.1 — Production Acceptance

**Preconditions:** `pnpm check` passes; Vercel / Railway API healthy. No migration required.

1. **Resume route and refresh:** Open a new Worker via Create → Worker; send one ordinary goal. Wait for the Builder conversation to save. Confirm URL becomes `/create/worker/<id>`. Refresh. Confirm the same Worker, messages, and Worker draft restore. Copy the link to a new tab; confirm the same Worker after login and data hydration. New Worker via Create must still intentionally start a new draft.
2. **My Creations title:** Name the draft PegWatch; wait for 'Conversation saved'. Open My Creations; confirm entry shows *PegWatch* with *In progress*, not *Untitled Creator Worker*. Refresh My Creations and check again; do not conflate an unreleased draft name with the published Worker-version name.
3. **Working status:** Submit a normal instruction. Immediately confirm an accessible `Agent Builder is working…` message appears until the API response; when done, it disappears. Induce a provider failure if safe; confirm retry leaves draft intact and user message visible.
4. **No wizard actions:** Normal replies must not show Test Worker / Use privately / Continue editing buttons. The persistent Review & test control opens explicit sandbox-test and private-use controls. Conversation remains usable after closing review.
5. **Scope and diff integrity:** Start from PegWatch (USDT/USDC, Ethereum/Arbitrum, read-only, on-demand). Add one Method rule; confirm 'Validated draft changes: Method / Expertise'. Ask for a no-op edit; confirm it says 'Draft configuration unchanged'. Refresh and confirm rules and Anti-jobs remain intact.
6. **Safety actions:** Without selecting Review & test, no Builder reply installs or publishes. Click Use privately, verify confirmation; cancel and verify no installation. Never publish private expertise merely to test the UI. A sandbox Job is real and may consume AI credits: do this only when ready.
7. **Responsive/accessibility:** Check desktop, narrow/mobile tabs, browser zoom, keyboard Enter/Shift+Enter, visible focus, status announcement, collapsed Anti-jobs and usable composer. Reduced motion respected.
8. **Limits:** Paste >8,000 characters; verify nothing is silently cut or submitted; original full text stays in composer; copy control available. No fake knowledge-import affordance.
9. **Account isolation:** Sign out, sign in as another account if available. Saved Worker link must not reveal owner data or silently re-create the old Worker under the wrong account.

**Stop deployment acceptance if:** lost or cross-account draft content; blank new Builder on valid owner bookmark; implicit test/install/publication; absent pending indicator; hidden truncation; restricted rules unexpectedly removed; untrue save or diff claims.
