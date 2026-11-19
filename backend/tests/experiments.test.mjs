import test from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
test('experiment APIs, stored CSV, invalid requests, offline service and live isolation',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'nexus3-lab-')),base='http://127.0.0.1:18084/api'
 const server=spawn(resolve('backend/build/Release/nexus_server.exe'),['18084',join(dir,'run.db')],{windowsHide:true,stdio:'ignore',env:{...process.env,NEXUS_AI_PORT:'19999'}})
 const request=async(path,method='GET',data)=>fetch(base+path,{method,headers:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)})
 const api=async(...args)=>{const r=await request(...args),j=await r.json();assert.equal(r.status,200,JSON.stringify(j));return j}
 try{
  for(let n=0;n<100;n++){try{if((await request('/health')).ok)break}catch{}await sleep(100)}
  const before=await api('/simulation/state');const input={scenario:'normal',duration:30,interval:3,seeds:[42,77]};const first=await api('/benchmarks','POST',input),second=await api('/benchmarks','POST',input)
  assert.equal(first.rows.length,4);for(let i=0;i<4;i++){const a={...first.rows[i]},b={...second.rows[i]};delete a.executionMs;delete b.executionMs;assert.deepEqual(a,b)}
  assert.deepEqual((await api(`/experiments/${first.experimentId}`)).rows,first.rows)
  const csv=await(await request(`/experiments/${first.experimentId}/csv`)).text();assert.equal(csv.trim().split('\n').length,5);assert.match(csv,/responseSamples/);assert.ok(csv.includes(String(first.rows[0].meanResponse)))
  const coverage=await api('/coverage','POST',{budget:2,samples:20,seed:42,threshold:25});assert.equal(coverage.rows.length,3);assert.ok(coverage.rows[1].coverage>=coverage.rows[0].coverage);assert.deepEqual((await api(`/experiments/${coverage.experimentId}`)).rows,coverage.rows)
  assert.equal((await request('/benchmarks','POST',{duration:9999})).status,400);assert.equal((await request('/coverage','POST',{candidates:[999]})).status,400)
  assert.equal((await api('/experiments')).length,3);assert.deepEqual(await api('/simulation/state'),before)
  const offline=await api('/ai/chat','POST',{question:'Summarize',allowOffline:true,experimentIds:[first.experimentId]});assert.equal(offline.provider,'offline');assert.equal(offline.providerError,'ai_unavailable');assert.match(offline.answer,/runId =/);assert.deepEqual(await api('/simulation/state'),before)
  assert.equal((await request('/ai/chat','POST',{question:'test'})).status,503)
  const concurrent=await Promise.all(Array.from({length:3},()=>request('/coverage','POST',{budget:4,samples:200})))
  assert.ok(concurrent.some(r=>r.status===200));assert.ok(concurrent.some(r=>r.status===409));assert.deepEqual(await api('/simulation/state'),before)
 }finally{const closed=new Promise(r=>server.once('exit',r));server.kill();await closed;await rm(dir,{recursive:true,force:true})}
})
