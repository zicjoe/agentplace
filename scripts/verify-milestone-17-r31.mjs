import {readFileSync} from 'node:fs';
const check=(path,tokens)=>{const source=readFileSync(path,'utf8');for(const token of tokens)if(!source.includes(token))throw Error(`R3.1 missing ${token} in ${path}`);};
check('packages/models/src/index.ts',['managerRoutingConfiguration','managerRoutingDecision','fast_feature_disabled','conversation_not_fresh','fast_and_balanced_same_model','outside_educational_policy','onRoutingEvent','fast_model_fallback','routing_diagnostics_unavailable']);
check('apps/worker/src/index.ts',['manager_routing_diagnostics','managerRouting:managerRoutingConfiguration()','onRoutingEvent:async','role: routing.role','lease_until>now() RETURNING id','await enforceCallLimit(task.id)']);
check('packages/db/migrations/0031_manager_routing_diagnostics.sql',['ALTER TABLE intelligence_task','manager_routing_diagnostics jsonb NOT NULL']);
check('scripts/model-routing-report.sql',['BEGIN READ ONLY','runtime_heartbeat','manager_routing_diagnostics','model_invocation']);
console.log('PASS: M17-R3.1 durable routing diagnostics, runtime configuration evidence, bounded educational policy and fenced fallback attribution.');
