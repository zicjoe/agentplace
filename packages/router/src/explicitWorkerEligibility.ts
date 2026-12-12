/** R4-F.1: an explicit Manager team is all-or-nothing at route time.
 * Compatibility is not authority, entitlement, or proof of a completed task. */
export type ExplicitWorkerReason = 'eligible'|'installed_version_unavailable'|'pinned_version_unavailable'|'worker_ineligible'|'no_compatible_capability'|'no_routable_read_capability'|'not_in_routed_team';
export interface ExplicitWorkerEligibility {
  policyVersion:'m17-r4f.1-v1';
  status:'accepted'|'rejected';
  reason:ExplicitWorkerReason;
  installedVersionId:string|null;
  routableMatchedCapabilityIds:string[];
}
export function assessExplicitWorker(args:{installedVersionId?:string;catalogVersionId?:string;eligible?:boolean;matchedCapabilityIds:readonly string[];routableReadCapabilityIds:readonly string[];inTeam:boolean}):ExplicitWorkerEligibility {
  const routableMatchedCapabilityIds=[...new Set(args.matchedCapabilityIds.filter(id=>args.routableReadCapabilityIds.includes(id)))];
  const reason:ExplicitWorkerReason=!args.installedVersionId?'installed_version_unavailable'
    :args.catalogVersionId!==args.installedVersionId?'pinned_version_unavailable'
    :!args.eligible?'worker_ineligible'
    :!args.matchedCapabilityIds.length?'no_compatible_capability'
    :!routableMatchedCapabilityIds.length?'no_routable_read_capability'
    :!args.inTeam?'not_in_routed_team':'eligible';
  return {policyVersion:'m17-r4f.1-v1',status:reason==='eligible'?'accepted':'rejected',reason,installedVersionId:args.installedVersionId??null,routableMatchedCapabilityIds};
}
