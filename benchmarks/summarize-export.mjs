import {readFileSync} from 'node:fs';
import {summarizeTask} from './ledger.mjs';
const [path,taskId,...extra]=process.argv.slice(2);
if(!path||!taskId||extra.length){console.error('Usage: node benchmarks/summarize-export.mjs <diagnostics.json> <exact-task-id>');process.exitCode=1;}else{
  try{console.log(JSON.stringify(summarizeTask(JSON.parse(readFileSync(path,'utf8').replace(/^\uFEFF/,'')),taskId),null,2));}
  catch(e){console.error(e.message);process.exitCode=1;}
}
