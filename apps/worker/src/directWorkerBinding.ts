/**
 * A direct Worker conversation is bound to one owner-installed Worker release.
 * The public Discover catalog is not the source of truth for private Workers.
 * Caller must obtain `installed` through an owner-scoped database lookup.
 */
export interface DirectWorkerBinding {
  workerId: string;
  workerVersionId: string;
}

export interface InstalledWorkerBindingCandidate {
  id: string;
  versionId: string;
  status: string;
  trustStatus: string;
}

const ineligibleStatuses = new Set(['paused', 'removed', 'blocked', 'limited']);

export function directWorkerBinding(
  conversationWorkerId: string | undefined,
  installed: InstalledWorkerBindingCandidate | null,
): DirectWorkerBinding | null {
  if (!conversationWorkerId || !installed) return null;
  if (installed.id !== conversationWorkerId || !installed.versionId) return null;
  if (installed.trustStatus === 'quarantined' || ineligibleStatuses.has(installed.status)) return null;
  return { workerId: installed.id, workerVersionId: installed.versionId };
}

export function isDirectWorkerLead(binding: DirectWorkerBinding, routeLeadWorkerId: string): boolean {
  return routeLeadWorkerId === binding.workerId;
}
