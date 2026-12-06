/** Scroll only the owned panel, never the document/outer application shell. */
export function scrollConversationToEnd(panel: HTMLElement | null): void {
  if (!panel) return;
  panel.scrollTop = panel.scrollHeight;
}

/** Navigating to a separate workspace should start at its heading. */
export function resetWorkspaceScroll(root: HTMLElement | null): void {
  if (!root) return;
  root.scrollTop = 0;
  root.querySelectorAll<HTMLElement>('[data-workspace-scroll]').forEach((panel) => { panel.scrollTop = 0; });
}

/** Reveal a target within its owned scroll panel without moving any ancestor. */
export function scrollPanelToTarget(panel: HTMLElement | null, target: HTMLElement | null): boolean {
  if (!panel || !target || !panel.contains(target) || panel.clientHeight === 0 || target.getClientRects().length === 0) return false;
  const top = panel.scrollTop + target.getBoundingClientRect().top - panel.getBoundingClientRect().top - panel.clientTop;
  panel.scrollTop = Math.max(0, Math.min(top, panel.scrollHeight - panel.clientHeight));
  return true;
}
