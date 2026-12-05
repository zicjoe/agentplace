// UI labels for the actual request phases. Never imply model token streaming
// or claim that a draft has been saved before the API confirms it.
export type BuilderProcessingPhase = 'creating-draft' | 'saving-instruction' | 'interpreting';

export function builderProcessingDetail(phase: BuilderProcessingPhase | null): string {
  switch (phase) {
    case 'creating-draft': return 'Preparing your private Worker draft…';
    case 'saving-instruction': return 'Saving your instruction before interpretation…';
    case 'interpreting': return 'Interpreting your instruction and checking proposed changes…';
    default: return 'Processing your instruction…';
  }
}
