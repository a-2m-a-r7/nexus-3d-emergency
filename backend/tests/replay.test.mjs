import {test} from 'node:test'
import assert from 'node:assert/strict'
import {spawn} from 'node:child_process'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join,resolve} from 'node:path'
import {setTimeout as sleep} from 'node:timers/promises'
test('replay HTTP is deterministic, isolated, durable and paginated',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'nexus3-replay-')),base='http://127.0.0.1:18083/api'
 const server=spawn(resolve('backend/build/Release/nexus_server.exe'),['18083',join(dir,'run.db')],{windowsHide:true,stdio:'ignore',env:{...process.env,NEXUS_AI_PORT:'19999'}})
 const api=async(path,method='GET',data)=>{const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});const j=await r.json();assert.equal(r.status,200,JSON.stringify(j));return j}
 const wait=async fn=>{for(let n=0;n<100;n++){try{const value=await fn();if(value)return value}catch{}await sleep(100)}throw Error('replay state deadline')}
 try{
  await wait(()=>api('/health'));await api('/simulation/config','PUT',{automatic:true,interval:2,startDelay:1,routePreviewSeconds:0,seed:123});await api('/incidents','POST',{node:98,severity:1,type:'medical'});await api('/simulation/speed','POST',{speed:20});await api('/simulation/start','POST');await wait(async()=>{const s=await api('/simulation/state');return s.time>=15&&s});await api('/simulation/pause','POST');const live=await api('/simulation/state');await wait(async()=>{const m=await api(`/replay/${live.runId}/meta`);return m.lastTick===Math.round(live.time*10)&&m});
  const final=await api(`/replay/${live.runId}?time=${live.time.toFixed(1)}`);assert.equal(final.replay.readOnly,true);delete final.replay;assert.deepEqual(final,live);
  for(const time of [0,1.5,5,11.2]){const state=await api(`/replay/${live.runId}?time=${time}`);assert.equal(state.vehicles.length,6);assert.equal(new Set(state.incidents.map(i=>i.id)).size,state.incidents.length);assert.equal(state.city.nodes.length,100)}
  assert.deepEqual(await api('/simulation/state'),live);
  const first=await api(`/events?run=${live.runId}&limit=3`),next=await api(`/events?run=${live.runId}&limit=3&before=${first.nextCursor}`);assert.equal(first.items.length,3);assert.ok(next.items.every(e=>e.id<first.nextCursor));
  await api('/simulation/reset','POST');await wait(async()=>{const m=await api(`/replay/${live.runId}/meta`);return m.closed});const saved=await api(`/replay/${live.runId}?time=${live.time.toFixed(1)}`);delete saved.replay;assert.deepEqual(saved,live);assert.equal((await api('/simulation/state')).incidents.length,0);
 }finally{const closed=new Promise(r=>server.once('exit',r));server.kill();await closed;await rm(dir,{recursive:true,force:true})}
})
