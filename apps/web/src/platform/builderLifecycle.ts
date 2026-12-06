/** Conversation can propose a lifecycle action, never authorize one. Exact
 * standalone commands bypass model usage; mixed teaching/editing stays in chat. */
export type BuilderLifecycleIntent = 'private' | 'test' | 'public' | 'update' | 'options';

export function builderLifecycleIntent(text:string):BuilderLifecycleIntent|null {
  const value=text.trim().toLowerCase().replace(/[.!?]+$/,'').replace(/^please\s+/,'').replace(/\s+/g,' ');
  if (/^(?:i(?:'m| am) ready(?: to (?:use|start using) (?:it|this worker|my worker))?|(?:i want to )?(?:start using|use|activate|install) (?:it|this worker|my worker)(?: privately)?|use privately|start using it|save privately|activate worker|let's put it to work)$/.test(value)) return 'private';
  if (/^(?:let's test (?:it|this worker|my worker)|(?:i want to )?test (?:it|this worker|my worker)|run (?:a )?(?:sandbox |scenario )?test)$/.test(value)) return 'test';
  if (/^(?:(?:i want to )?publish (?:it|this worker|my worker)(?: publicly| to discover)?|publish publicly|publish to discover|make (?:it|this worker|my worker) public|i want other people to use it|i want to monetize (?:it|this worker|my worker)|monetize (?:it|this worker|my worker))$/.test(value)) return 'public';
  if (/^(?:update (?:my|the|this) (?:installed )?worker|update it|update installed version|install the latest version)$/.test(value)) return 'update';
  if (/^(?:what(?:'s| is) next|what can i do next|i am done|i'm done|finish setup|i'm happy with it)$/.test(value)) return 'options';
  return null;
}

export function builderReadiness(draft:{name:string;jobContract:string;responsibilities:string[];antiJobs:string[];authorityDefault:string}):string[] {
  const missing:string[]=[];
  if (!draft.name.trim() || draft.name==='Untitled Creator Worker') missing.push('a Worker name');
  if (!draft.jobContract.trim()) missing.push('a Job Contract');
  if (!draft.responsibilities.some(item=>item.trim())) missing.push('responsibilities');
  if (!draft.antiJobs.some(item=>item.trim())) missing.push('safety exclusions');
  if (!/research|recommend|observe|no wallet authority|no financial authority/i.test(draft.authorityDefault)) missing.push('a read-only authority boundary');
  return missing;
}

export function knowledgeSelectionPending(library:{documents:Array<{id:string;selected:boolean}>;releasedDocumentIds:string[]}):boolean {
  return JSON.stringify(library.documents.filter(item=>item.selected).map(item=>item.id).sort())!==JSON.stringify([...library.releasedDocumentIds].sort());
}

/** Suggestions are transition-driven, not an always-visible action panel. */
export type BuilderAdaptiveHint = 'ready'|'improvements'|'activated'|null;
export function adaptiveBuilderHint(state:{wasReady:boolean;ready:boolean;installed:boolean;alreadyHasUpdate:boolean;changed:boolean;teaching:boolean}):BuilderAdaptiveHint {
  if(!state.ready)return null;
  if(state.installed)return state.changed&&!state.alreadyHasUpdate?'improvements':null;
  return !state.wasReady&&!state.teaching?'ready':null;
}
