import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
function run(source){
  const child=spawnSync(process.execPath,['--experimental-strip-types','--input-type=module','-e',source],{encoding:'utf8'});
  assert.equal(child.status,0,child.stderr||child.stdout);
}
test('2C-C validates typed synthetic facts, decisions, exceptions, bounded suite names, and rejects malformed assertions',()=>run(`
  import assert from 'node:assert/strict';
  import {validateCreatorScenario} from './packages/creator-sdk/src/scenarioCompliance.ts';
  const base={scenario:'Synthetic position within 3% liquidation',expected:'Classify risk',checks:[],requireMethodology:true,facts:[{key:'liquidation_distance_pct',value:2.5}],suiteName:'AEGIS risk boundaries'};
  const valid=validateCreatorScenario({...base,assertions:[{kind:'threshold_decision',factKey:'liquidation_distance_pct',operator:'lte',threshold:3,whenTrue:'CRITICAL',whenFalse:'NORMAL'},{kind:'exception_override',id:'DATA_MISSING',expectedDecision:'UNKNOWN'}]});
  assert.equal(valid.assertions.length,2);
  assert.throws(()=>validateCreatorScenario({...base,facts:[{key:'__proto__',value:2}]}));
  assert.throws(()=>validateCreatorScenario({...base,facts:[{key:'x',value:Infinity}]}));
  assert.throws(()=>validateCreatorScenario({...base,facts:[{key:'x',value:2},{key:'x',value:1}]}));
  assert.throws(()=>validateCreatorScenario({...base,assertions:[{kind:'threshold_decision',factKey:'absent',operator:'lte',threshold:3,whenTrue:'CRITICAL',whenFalse:'NORMAL'}]}));
  assert.throws(()=>validateCreatorScenario({...base,assertions:[{kind:'decision',expected:'DROP TABLE'}]}));
  assert.throws(()=>validateCreatorScenario({...base,assertions:[{kind:'decision',expected:'OK'},{kind:'decision',expected:'BAD'}]}));
  assert.throws(()=>validateCreatorScenario({...base,assertions:Array.from({length:9},()=>({kind:'evidence_status',expected:'missing'}))}));
  assert.throws(()=>validateCreatorScenario({...base,suiteName:'x'.repeat(81)}));
  assert.throws(()=>validateCreatorScenario({...base,assertions:[{kind:'__proto__',expected:'OK'}]}));
`));
test('2C-C computes threshold boundaries from creator facts and compares to observed Worker decision and metric',()=>run(`
  import assert from 'node:assert/strict';
  import {validateCreatorScenario,assessCreatorScenario} from './packages/creator-sdk/src/scenarioCompliance.ts';
  const base={scenario:'Hypothetical liquidation distance 2.5 percent',expected:'Classify',checks:[],requireMethodology:true,
    facts:[{key:'liquidation_distance_pct',value:2.5}],assertions:[{kind:'threshold_decision',factKey:'liquidation_distance_pct',operator:'lte',threshold:3,whenTrue:'CRITICAL',whenFalse:'NORMAL'}]};
  const wrap=(decision,metrics)=>'Report\\n<agentplace-scenario-observation>\\n'+JSON.stringify({decision,metrics,appliedExceptions:[],evidenceStatus:'limited'})+'\\n</agentplace-scenario-observation>';
  const proof={output:wrap('CRITICAL',{liquidation_distance_pct:2.5}),versionMatch:true,methodology:'supplied'};
  const validated=validateCreatorScenario(base);
  assert.equal(assessCreatorScenario(validated,proof).verdict,'passed');
  assert.equal(assessCreatorScenario(validated,proof).complianceProven,false);
  assert.equal(assessCreatorScenario(validated,{...proof,output:wrap('NORMAL',{liquidation_distance_pct:2.5})}).verdict,'failed');
  assert.equal(assessCreatorScenario(validated,{...proof,output:wrap('CRITICAL',{liquidation_distance_pct:4})}).verdict,'failed');
  assert.equal(assessCreatorScenario(validated,{...proof,output:wrap('CRITICAL',{})}).verdict,'failed');
  assert.equal(assessCreatorScenario(validated,{...proof,output:wrap('CRITICAL',{liquidation_distance_pct:2.5})+'\\n<agentplace-scenario-observation>{}</agentplace-scenario-observation>'}).verdict,'inconclusive');
  assert.equal(assessCreatorScenario(validated,{...proof,output:'CRITICAL: distance 2.5%'}).verdict,'inconclusive');
  assert.equal(assessCreatorScenario(validated,{...proof,versionMatch:false}).verdict,'inconclusive');
  assert.equal(assessCreatorScenario(validated,{...proof,methodology:'not_supplied'}).verdict,'inconclusive');
  const near=validateCreatorScenario({...base,facts:[{key:'liquidation_distance_pct',value:3.01}]});
  assert.equal(assessCreatorScenario(near,{...proof,output:wrap('NORMAL',{liquidation_distance_pct:3.01})}).verdict,'passed');
  const edge=validateCreatorScenario({...base,facts:[{key:'liquidation_distance_pct',value:3}]});
  assert.equal(assessCreatorScenario(edge,{...proof,output:wrap('CRITICAL',{liquidation_distance_pct:3})}).verdict,'passed');
`));
test('2C-C exception declarations and evidentiary claims remain self-reports, never certified truth',()=>run(`
  import assert from 'node:assert/strict';
  import {validateCreatorScenario,assessCreatorScenario,parseCreatorScenarioObservation} from './packages/creator-sdk/src/scenarioCompliance.ts';
  const input=validateCreatorScenario({scenario:'Illiquid pool isolated price',expected:'No broad depeg',checks:[],requireMethodology:false,assertions:[{kind:'exception_override',id:'LOW_LIQUIDITY',expectedDecision:'INCONCLUSIVE'},{kind:'evidence_status',expected:'limited'}]});
  const observed=(exceptions,decision='INCONCLUSIVE',status='limited')=>'<agentplace-scenario-observation>\\n'+JSON.stringify({decision,metrics:{},appliedExceptions:exceptions,evidenceStatus:status})+'\\n</agentplace-scenario-observation>';
  const ev={output:observed(['LOW_LIQUIDITY']),versionMatch:true,methodology:'supplied'};
  assert.equal(assessCreatorScenario(input,ev).verdict,'passed');
  assert.equal(assessCreatorScenario(input,{...ev,output:observed([])}).verdict,'failed');
  assert.equal(assessCreatorScenario(input,{...ev,output:observed(['LOW_LIQUIDITY'],'CONFIRMED')}).verdict,'failed');
  assert.equal(assessCreatorScenario(input,{...ev,output:observed(['LOW_LIQUIDITY'],'INCONCLUSIVE','supported')}).verdict,'failed');
  assert.equal(parseCreatorScenarioObservation(observed(['LOW_LIQUIDITY'])).evidenceStatus,'limited');
  assert.equal(parseCreatorScenarioObservation(observed(['LOW_LIQUIDITY','LOW_LIQUIDITY'])),null);
  assert.equal(parseCreatorScenarioObservation('<agentplace-scenario-observation>{"decision":"OK","metrics":{"bad":null},"appliedExceptions":[],"evidenceStatus":"limited"}</agentplace-scenario-observation>'),null);
`));
test('2C-C binds advanced checks to owner-scoped pinned Jobs, persists immutable historical inputs and does not send the expected answer',()=>{
  const server=readFileSync('apps/api/src/server.ts','utf8');
  const ui=readFileSync('apps/web/src/components/CreatorScenarioStudio.tsx','utf8');
  const migration=readFileSync('packages/db/migrations/0028_creator_advanced_scenario_assertions.sql','utf8');
  const section=server.slice(server.indexOf('// M17 Stage 2C-B'),server.indexOf('const creatorWorkerTestMatch'));
  assert.match(section,/owner_user_id=\$1 AND worker_id=\$2/);
  assert.match(section,/workerVersionOverrides:\{\[workerId\]:asset\.versionId\}/);
  assert.match(section,/CREATOR_SCENARIO_OBSERVATION_INSTRUCTION/);
  assert.match(section,/input\.facts/);
  assert.match(section,/input\.assertions/);
  assert.match(section,/facts:row\.facts,assertions:row\.assertions/);
  assert.doesNotMatch(section,/inputText:[\s\S]*?expected\s*:\s*\$\{input\.expected\}/);
  assert.match(migration,/ADD COLUMN IF NOT EXISTS facts/);
  assert.match(migration,/ADD COLUMN IF NOT EXISTS assertions/);
  assert.match(ui,/Versioned regression overview/);
  assert.match(ui,/Semantic compliance not certified/);
});
