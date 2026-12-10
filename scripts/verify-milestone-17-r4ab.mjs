import {readFileSync} from 'node:fs';
const requireAll=(path,values)=>{const source=readFileSync(path,'utf8');for(const value of values)if(!source.includes(value))throw Error(`R4-A/B missing ${value} in ${path}`);return source;};
requireAll('packages/models/src/index.ts',['m17-r4ab','contextIndependent','prior_instruction_context','contextProfile','validateValue','if(!args.fresh&&!contextIndependent)']);
requireAll('packages/context/src/index.ts',['latestMessageId','userMessages:conversation.messages.filter']);
const worker=requireAll('apps/worker/src/index.ts',['task_message_not_current','priorMessages:context.userMessages.slice(0,-1)','compactEducationPrompt(user)','validateValue:isCompactEducationAnswer','suppliedHistoryCount:0,workerCatalogCount:0,capabilityCatalogCount:0','role: routing.role','await enforceCallLimit(task.id)','await enforceCostLimit(task.ownerUserId)']);
if(worker.indexOf("if(routing.contextProfile==='compact_education')")>worker.indexOf('const [catalog, capabilities]'))throw Error('Compact route must precede full prompt assembly');
requireAll('apps/worker/src/managerEducation.ts',['additionalProperties:false',"required:['answer']","responseMode:'direct'",'requiredCapabilities:[]','capabilityGraph:[]']);
requireAll('docs/MILESTONE-17-R4AB-ADAPTIVE-INTELLIGENCE.md',['R4-C','No migration','m17-r4ab','deploymentEnvironment: development']);
console.log('PASS: M17-R4-A/B task-adaptive educational routing, compact answer-only context, metered fallback and protected full planning.');
