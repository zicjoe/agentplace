# M17 Stage 2A.1 — Visible Builder Processing (production defect fix)

## Observed production defect

A creator sent a Worker creation or editing message, but the Builder appeared to do nothing until a completed response suddenly appeared. The previous M17 2A.1 indicator existed only in the scrollable chat and scroll-to-end was not triggered by pending/request-state transitions. As a result, the loading bubble could be outside the viewport with no other visible feedback.

## Changes

1. **Persistent activity near composer:** While the real Builder API call is in flight, show a live, accessible status immediately above the composer. This remains visible even if the transcript is long or scrolled away.
2. **Conversation activity bubble:** Render an AgentPlace-branded, three-dot pending reply in the transcript. Scroll the owned conversation pane when the pending state appears, changes phase or completes.
3. **Header and Send feedback:** Show a compact Working badge and active send spinner; disable duplicate sends while processing. A synchronous ref guard also closes the double-submit race before React commits state.
4. **Truthful phases:** Distinguish the actual create-draft, save-instruction, and interpret-request calls. Do not fake token streaming, percentile progress, tool calls, or job execution.
5. **Cleanup on success/failure:** Remove pending feedback on both paths, preserve existing failed-turn retry behavior, and leave financial authority and publication boundaries unchanged.
6. **No migrations:** No schema changes, new providers, Scheduler changes, additional AI calls or financial permission changes.

## Validation

- Run `pnpm check` (mandatory before push).
- Production acceptance: create a new Worker with a one-sentence brief, and verify an immediate, persistent **Agent Builder is working…** status above the composer and three-dot pending reply until the Builder response arrives.
- Repeat within existing PegWatch using a safe, read-only instruction, ensuring activity persists if the conversation is scrolled away.
- Confirm the indicator ends when the reply appears, and Send is re-enabled.
- Verify no unauthorized test/install/publish triggers and that the existing draft remains intact after refresh.
- On a *naturally occurring* API failure, verify pending feedback clears, error appears, and Retry is offered. Avoid causing paid failures just to test this case.
- Check mobile Chat tab, reduced motion setting, and screen-reader status announcement.

## Limits

This is *real waiting-state feedback*, not streaming model text. Live incremental reasoning/tool progress would require explicit backend event streaming and is out of scope for this corrective release. Production behavior remains unverified until the deployment is tested.
