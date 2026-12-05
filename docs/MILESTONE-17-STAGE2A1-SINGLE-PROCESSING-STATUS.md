# M17 Stage 2A.1 — Single Primary Builder Processing Status

## Motivation

Production acceptance confirmed that Agent Builder now shows working feedback, but it showed **two full status messages** for the same pending request: one in the conversation and another above the composer. The header also repeated a working badge. This unnecessarily duplicated information, especially on small screens.

## Implemented behavior

- **One primary status in the transcript.** A single Agent Builder pending reply appears immediately after Send. The same reply includes the verified backend phase: creating the private draft, saving the instruction, or interpreting the instruction. No token streaming or tool progress is fabricated.
- **Follow only when appropriate.** New submissions and explicit retry actions scroll the owned conversation pane to the current activity. When creators manually scroll upward while processing, the Builder preserves their reading position instead of forcing them back down at each phase transition.
- **Small contextual fallback.** Only when a request is still pending **and** the conversation is scrolled away from the latest activity, a compact `Working · View latest` control appears above the composer. Selecting it jumps to the active reply and hides the fallback. There is no duplicate full-size status.
- **An unread-reply hint.** If the response completes while the creator is reading earlier conversation content, the compact control changes to `New reply · View latest`. It disappears when the creator returns to the latest message.
- **No duplicate header announcements.** The header retains Worker draft context; it no longer repeats the working copy or Working pill. The in-conversation reply is the single live region announced to screen readers. The compact fallback is a regular action rather than a second live region.
- **Existing safety and reliability remain.** This update does not modify the Builder model requests, draft persistence, retries, duplicate-submit guard, Creator validation, review/test flow, financial authority, backend services, or migrations.

## Technical changes

- `apps/web/src/components/AgentBuilder.tsx`: in-conversation live status, context-aware fallback, scroll-follow policy, unread-reply action, reduced-motion-aware animations, and no duplicated header status.
- `apps/web/src/platform/builderScroll.ts`: pure scroll-proximity and fallback visibility helpers.
- `tests/m17-builder-visible-processing.test.mjs` and `tests/m17-builder-single-working-status.test.mjs`: updated regression checks, including pure boundary behavior, pending lifecycle, screen-reader announcement count, and scroll-away behavior.

## Acceptance matrix

1. **Normal creation:** Start a new private Worker with a short brief. One pending reply must appear immediately; the composer shows no duplicate full-size working message.
2. **Existing draft:** Ask PegWatch for a harmless read-only rule update. Verify the same single pending reply. PegWatch's mission, networks and restrictions must remain unchanged unless explicitly edited.
3. **Scroll away during processing:** While waiting, scroll upward in a long Builder conversation. The page must not snap down when processing phases change. A compact `Working · View latest` action should appear near the composer.
4. **Return to latest:** Select the compact action. It must scroll **only the conversation pane** to the pending reply and hide the fallback.
5. **Finish while scrolled away:** Let a reply complete while reviewing earlier messages. The compact action must say `New reply · View latest` until the user opens or scrolls back to the latest reply.
6. **Completion/failure:** Pending state must clear on success or API failure. Retry must retain previously saved draft and instructions; it must not trigger duplicate model requests.
7. **Accessibility/responsiveness:** Check keyboard navigation, screen-reader live announcements, reduced motion, small/mobile viewports and no scrolling of the outer app shell.
8. **Refresh:** Existing PegWatch Builder URL and saved session must still restore normally.

## Verification status

- Focused tests: run `node --test tests/m17-builder-single-working-status.test.mjs tests/m17-builder-visible-processing.test.mjs tests/m17-premium-builder.test.mjs`.
- Repository formatting, lint, secrets, and milestone 0–17 (including Stage 2A/2A.1) verification scripts were checked in the candidate environment.
- Full `pnpm check` remains **required in the user's installed Windows workspace**, because the candidate environment does not have the workspace dependencies/build outputs needed for the complete suite.
- Actual visual acceptance in deployed browsers is still required; source-level checks alone do not prove production UX.

## Scope limits

This remains one real request-based working indicator, **not** live token streaming. No new database migration. No Railway Scheduler changes. No expansion of mainnet execution or autonomy.
