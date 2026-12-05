// Used only by the Builder's owned conversation pane. The app shell must not
// scroll in response to an assistant message or while a request is running.
interface BuilderScrollMetrics {
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
}

export function isBuilderConversationNearBottom(panel: BuilderScrollMetrics | null, threshold = 48): boolean {
  if (!panel) return true;
  return panel.scrollHeight - panel.clientHeight - panel.scrollTop <= threshold;
}

// The compact composer fallback is strictly contextual: never show two active
// processing messages when the pending assistant reply is already visible.
export function showBuilderScrollAwayStatus(isPending: boolean, isAtLatest: boolean): boolean {
  return isPending && !isAtLatest;
}
