import test from 'node:test'
import assert from 'node:assert/strict'
import {explain} from './explain.mjs'
const state={runId:7,revision:19,time:30,config:{dispatchPolicy:'nearest_cost'},analytics:{total:5,pending:2,arrivals:3,averageResponse:12.5},incidents:[]}
test('offline summary cites actual records without a provider request',async()=>{
 const r=await explain('summary',state,[],{offlineOnly:true,fetch:()=>{throw Error('unexpected network')}})
 assert.equal(r.body.provider,'offline');assert.equal(r.body.evidence['analytics.averageResponse'],12.5);assert.match(r.body.answer,/analytics.pending = 2/)
})
test('mocked structured provider selects metric IDs, values rendered locally',async()=>{
 const r=await explain('summary',state,[],{key:'mock',structured:true,fetch:async(url,opts)=>{const p=JSON.parse(opts.body);assert.equal(p.text.format.strict,true);assert.equal(p.store,false);return {ok:true,json:async()=>({output:[{content:[{type:'output_text',text:JSON.stringify({facts:['analytics.total'],hypotheses:['Causality is unverified.'],recommendations:['Compare seeded runs.']})}]}]})}}})
 assert.equal(r.status,200);assert.equal(r.body.provider,'openai');assert.match(r.body.answer,/analytics.total = 5/)
})
for(const text of ['not JSON',JSON.stringify({facts:['invented.metric'],hypotheses:[],recommendations:[]}),JSON.stringify({facts:['analytics.total'],hypotheses:[],recommendations:[],extra:'bad'})])test('rejects malformed or invented mocked evidence: '+text,async()=>{
 const r=await explain('summary',state,[],{key:'mock',structured:true,fetch:async()=>({ok:true,json:async()=>({output:[{content:[{type:'output_text',text}]}]})})});assert.equal(r.body.error.code,'ai_invalid_output')
})
test('explicit offline fallback preserves sanitized provider failure code',async()=>{
 const r=await explain('summary',state,[],{key:'mock',allowOffline:true,fetch:async()=>({ok:false,status:429,json:async()=>({error:{code:'credit_balance_exhausted',message:'private'}})})})
 assert.equal(r.status,200);assert.equal(r.body.providerError,'ai_credits_exhausted');assert.equal(r.body.provider,'offline');assert.ok(!r.body.answer.includes('private'))
})
