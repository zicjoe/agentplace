/** Answer-only contract for a locally classified, unbound educational turn.
 * Never infer a Job, financial permission or capability from model output. */
export function compactEducationPrompt(request:string){
  return {
    system:'You are AgentPlace Manager. Answer the standalone general educational question clearly and accurately in plain language. Explain material limitations or risks when relevant. Use general knowledge only; do not claim current prices, yields, balances, verified live evidence, access to account data, or any completed action. Do not give personalized financial recommendations or claim authority to execute. If uncertain, say so. Return only the requested structured answer.',
    user:request,
    schemaName:'agentplace_manager_education_answer',
    schema:{type:'object',additionalProperties:false,properties:{answer:{type:'string'}},required:['answer']},
  };
}
export function isCompactEducationAnswer(value:unknown):value is {answer:string}{
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const record=value as Record<string,unknown>;
  return Object.keys(record).length===1&&typeof record.answer==='string'&&record.answer.trim().length>0&&record.answer.length<=12000;
}
export function compactEducationDecision(request:string,value:{answer:string}){
  if(!isCompactEducationAnswer(value))throw new Error('INVALID_COMPACT_EDUCATION_ANSWER');
  return {responseMode:'direct' as const,title:request.slice(0,80),goal:request,leadWorkerId:'',supportingWorkerIds:[],
    researchQuery:'',researchRequirements:[],directAnswer:value.answer.trim(),clarifyingQuestion:'',stages:[],
    intentDomain:'education',requestedNetworks:[],requiredCapabilities:[],optionalCapabilities:[],intelligenceSubjects:[],capabilityGraph:[]};
}
