import { test } from 'node:test'
import assert from 'node:assert/strict'
import { explain } from './explain.mjs'
const state = {runId: 7, revision: 21, analytics: {total: 4}}
test('Arabic analysis receives actual route, dispatch candidates, district samples and history',async()=>{
 const evidence={...state,lastRoute:{roads:[1,2],cost:15,reason:'congestion'},activity:[{code:'dispatch',params:{candidates:[{unit:1,cost:15},{unit:2,cost:20}]}}],analytics:{districts:[{district:2,arrivals:3,averageResponse:21}]}}
 const history=[{runId:4,config:{seed:303},analytics:{resolved:2}},{runId:5,config:{seed:404},analytics:{resolved:3}}]
 const r=await explain('قارن السيناريوهين',evidence,history,{key:'test-only',language:'ar',fetch:async(url,options)=>{const payload=JSON.parse(options.body),input=JSON.parse(payload.input);assert.deepEqual(input.authoritativeState,evidence);assert.deepEqual(input.historicalRuns,history);assert.match(payload.instructions,/Respond in Arabic/);assert.match(payload.instructions,/baseCost/);return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:'تحليل موثّق'}]}]})}}})
 assert.equal(r.body.answer,'تحليل موثّق');assert.equal(r.body.runId,7)
})
test('missing credentials are graceful and never call provider', async () => {
  const r = await explain('Summary', state, [], {key:'', fetch:()=>{throw Error('must not call')}})
  assert.equal(r.status,503); assert.equal(r.body.error.code,'ai_not_configured')
})
test('sends authoritative state and extracts Responses output', async () => {
  const r = await explain('Summary',state,[],{key:'test-only',fetch:async(url,options)=>{
    assert.equal(url,'https://api.openai.com/v1/responses')
    const payload=JSON.parse(options.body)
    assert.deepEqual(JSON.parse(payload.input).authoritativeState,state)
    assert.equal(payload.store,false)
    return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:'Four incidents.'}]}]})}
  }})
  assert.equal(r.status,200); assert.equal(r.body.answer,'Four incidents.'); assert.equal(r.body.revision,21)
})
test('handles rate limits without exposing upstream errors', async()=>{
  const r=await explain('Summary',state,[],{key:'test-only',fetch:async()=>({ok:false,status:429})})
  assert.equal(r.status,429);assert.equal(r.body.error.code,'ai_rate_limit')
})
test('handles timeout',async()=>{const r=await explain('Summary',state,[],{key:'test-only',fetch:async()=>{const e=Error();e.name='TimeoutError';throw e}});assert.equal(r.status,504)})
test('distinguishes exhausted credits from transient request throttling without exposing provider text',async()=>{
 const r=await explain('Summary',state,[],{key:'test-only',fetch:async()=>({ok:false,status:429,json:async()=>({error:{code:'credit_balance_exhausted',type:'insufficient_quota',message:'private provider content'}})})})
 assert.equal(r.status,429);assert.equal(r.body.error.code,'ai_credits_exhausted');assert.ok(!JSON.stringify(r).includes('private provider content'))
})
test('quota and spend-limit errors require billing action rather than a timed retry',async()=>{
 for(const code of ['insufficient_quota','organization_spend_limit_exceeded','project_spend_limit_exceeded','organization_usage_limit_exceeded']){
  const r=await explain('Summary',state,[],{key:'test-only',fetch:async()=>({ok:false,status:429,json:async()=>({error:{code,type:'insufficient_quota'}})})})
  assert.equal(r.body.error.code,'ai_quota')
 }
})
test('handles provider errors and malformed output',async()=>{
  let r=await explain('Summary',state,[],{key:'test-only',fetch:async()=>({ok:false,status:401})});assert.equal(r.status,502)
  r=await explain('Summary',state,[],{key:'test-only',fetch:async()=>({ok:true,json:async()=>({})})});assert.equal(r.status,502)
})
