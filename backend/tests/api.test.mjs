import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import {createServer} from 'node:http'

const dir=await mkdtemp(join(tmpdir(),'nexus-api-')), db=join(dir,'test.db')
const executable=process.env.NEXUS_SERVER||resolve(process.platform==='win32'?'backend/build/Release/nexus_server.exe':'backend/build/nexus_server')
const base='http://127.0.0.1:18080'
let server
// Explicit mocked trusted-service boundary; never contacts the user's provider account.
const mockAI=createServer((req,res)=>{res.setHeader('Content-Type','application/json');if(req.url==='/health'){res.end(JSON.stringify({ok:true,configured:false}));return}res.statusCode=503;res.end(JSON.stringify({error:{code:'ai_not_configured',message:'Mocked missing credentials'}}))})
await new Promise(resolve=>mockAI.listen(18881,'127.0.0.1',resolve))
async function start(){
  server=spawn(executable,['18080',db],{windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,NEXUS_AI_PORT:'18881'}})
  let errors='';server.stderr.on('data',d=>errors+=d);server.on('error',e=>errors+=e.message)
  for(let n=0;n<100;n++){try{if((await fetch(base+'/api/health')).ok)return}catch{}await sleep(100)}
  throw Error('Server did not start: '+errors)
}
async function stop(){if(!server)return;const done=new Promise(resolve=>server.once('exit',resolve));server.kill();await done}
async function request(path,method='GET',data){const response=await fetch(base+'/api'+path,{method,headers:{'Content-Type':'application/json'},body:data===undefined?undefined:JSON.stringify(data)});return {status:response.status,body:await response.json()}}
async function ok(path,method='GET',data){const r=await request(path,method,data);assert.equal(r.status,200,JSON.stringify(r.body));return r.body}
async function until(predicate,timeout=8000){const end=Date.now()+timeout;while(Date.now()<end){const state=await ok('/simulation/state');if(predicate(state))return state;await sleep(70)}throw Error('State condition timed out')}
test('C++ REST integration and restart persistence',async t=>{
 try{
  await start()
  await t.test('health, graph, vehicles and structured errors',async()=>{
    assert.equal((await ok('/health')).engine,'C++17');assert.equal((await ok('/city')).nodes.length,100);assert.equal((await ok('/roads')).length,179);assert.equal((await ok('/vehicles')).length,6);assert.equal((await ok('/vehicles/1')).id,1)
    assert.equal((await request('/vehicles/99')).status,404);assert.equal((await request('/unknown')).status,404)
    const response=await fetch(base+'/api/incidents',{method:'POST',body:'{broken'});assert.equal(response.status,400);assert.ok((await response.json()).error)
  })
  await t.test('input validation is atomic and routing uses closures',async()=>{
    assert.equal((await request('/incidents','POST',{node:999,severity:1,type:'medical'})).status,400)
    assert.equal((await request('/incidents','POST',{node:3,severity:1.5,type:'medical'})).status,400)
    assert.equal((await ok('/incidents')).length,0)
    assert.equal((await request('/simulation/speed','POST',{speed:0})).status,400)
    assert.equal((await request('/simulation/config','PUT',{automatic:'yes'})).status,400)
    assert.equal((await request('/simulation/config','PUT',{locations:[4294967296]})).status,400)
    assert.deepEqual((await ok('/simulation/config')).locations,[])
    assert.equal((await request('/routes/calculate','POST',{from:4294967296,to:1})).status,400)
    const route=await ok('/routes/calculate','POST',{from:0,to:5});assert.ok(route.reachable);assert.equal(route.nodes[0],0);assert.equal(route.nodes.at(-1),5)
    assert.equal(route.alternatives.length,4);assert.deepEqual(route.alternatives[0].roads,route.roads);assert.ok(route.alternatives.every(path=>path.cost>=route.cost));
    await ok('/roads/0/close','POST',{});const alternate=await ok('/routes/calculate','POST',{from:0,to:5});assert.ok(alternate.cost>route.cost)
    await ok('/roads/0/open','POST',{});assert.equal((await ok('/routes/calculate','POST',{from:0,to:5})).cost,route.cost)
  })
  await t.test('concurrent resets publish the latest allocated run',async()=>{
    const results=await Promise.all(Array.from({length:8},()=>ok('/simulation/reset','POST',{})));
    assert.equal((await ok('/simulation/state')).runId,Math.max(...results.map(s=>s.runId)));
    assert.equal(new Set(results.map(s=>s.runId)).size,8);
  })
  await t.test('pending edits and cancellation obey lifecycle',async()=>{
    const i=await ok('/incidents','POST',{node:12,severity:4,type:'fire'});await ok(`/incidents/${i.id}`,'PATCH',{severity:1,description:'Updated'});assert.equal((await ok(`/incidents/${i.id}`)).severity,1);await ok(`/incidents/${i.id}/cancel`,'POST',{});assert.equal((await ok(`/incidents/${i.id}`)).status,'cancelled')
  })
  await t.test('worker dispatches, moves, reroutes, arrives and resolves without browser',async()=>{
    await ok('/simulation/reset','POST',{});await ok('/simulation/config','PUT',{automatic:false,returnToStation:false});const i=await ok('/incidents','POST',{node:35,severity:1,type:'medical',service:1});await ok('/simulation/speed','POST',{speed:10});await ok('/simulation/start','POST',{})
    let s=await until(s=>s.vehicles[0].progress>0&&s.vehicles[0].status==='en_route');const v=s.vehicles[0];assert.ok(Math.hypot(v.x+20,v.z+20)>0)
    const roads=s.city.roads;const a=v.route[v.segment],b=v.route[v.segment+1];const road=roads.find(r=>(r.from===a&&r.to===b)||(r.to===a&&r.from===b));await ok(`/roads/${road.id}/close`,'POST',{})
    s=await until(s=>s.analytics.reroutes>=1);assert.ok(s.analytics.reroutes>=1)
    s=await until(s=>s.incidents[0].status==='resolved');assert.equal(s.analytics.resolved,1);assert.equal(s.analytics.arrivals,1);assert.equal(s.vehicles[0].status,'available');assert.equal(s.vehicles[0].history.length,1);assert.equal((await ok(`/incidents/${i.id}`)).status,'resolved')
    assert.equal((await request(`/incidents/${i.id}/cancel`,'POST',{})).status,400)
    const times=s.activity.filter(e=>e.kind==='arrival'||e.kind==='resolved');assert.equal(times.length,2);assert.ok(times[1].time>times[0].time)
  })
  await t.test('pause, resume, automatic schedules and speed',async()=>{
    await ok('/simulation/reset','POST',{});await ok('/simulation/config','PUT',{automatic:true,interval:1,startDelay:1,seed:7});await ok('/simulation/start','POST',{});await until(s=>s.time>=1.2);await ok('/simulation/pause','POST',{});const paused=await ok('/simulation/state');await sleep(250);assert.equal((await ok('/simulation/state')).time,paused.time)
    await ok('/simulation/speed','POST',{speed:5});await ok('/simulation/resume','POST',{});const s=await until(s=>s.time>=paused.time+2);assert.ok(s.analytics.total>=3);await ok('/simulation/pause','POST',{})
  })
  await t.test('traffic uses effective costs and automatically updates route evidence',async()=>{
    await ok('/simulation/scenario','POST',{name:'normal'});await ok('/simulation/config','PUT',{automatic:false});
    const first=await ok('/routes/calculate','POST',{from:0,to:1});assert.deepEqual(first.roads,[0]);
    await ok('/roads/0/traffic','POST',{factor:8});let state=await ok('/simulation/state');assert.equal(state.city.roads[0].cost,state.city.roads[0].baseCost*8);assert.ok(state.lastRoute.cost>first.cost);assert.ok(!state.lastRoute.roads.includes(0));assert.equal(state.lastRoute.reason,'congestion');assert.ok(state.activity.some(e=>e.code==='route_calculated'&&e.params.reason==='congestion'));
    assert.equal((await request('/roads/0/traffic','POST',{factor:0})).status,400);assert.equal((await ok('/roads'))[0].factor,8);
    await ok('/roads/0/traffic','POST',{factor:1});assert.equal((await ok('/simulation/state')).lastRoute.cost,first.cost);
  })
  await t.test('scenario presets expose connected alternatives and genuinely isolated destinations',async()=>{
    assert.equal((await ok('/scenarios')).length,5);await ok('/simulation/scenario','POST',{name:'main_closure'});assert.ok((await ok('/routes/calculate','POST',{from:44,to:45})).nodes.length>2);
    await ok('/simulation/scenario','POST',{name:'isolated'});assert.equal((await ok('/routes/calculate','POST',{from:0,to:66})).reachable,false);await ok('/simulation/start','POST',{});await until(s=>s.time>=.2);await ok('/simulation/pause','POST',{});const state=await ok('/simulation/state');assert.equal(state.incidents[0].status,'pending');assert.equal(state.incidents[0].reasonCode,'unreachable');const bridge=state.city.roads.find(r=>r.closed);await ok(`/roads/${bridge.id}/open`,'POST',{});assert.equal((await ok('/simulation/state')).lastRoute.reachable,true);
    const before=(await ok('/simulation/state')).runId;assert.equal((await request('/simulation/scenario','POST',{name:'unknown'})).status,400);assert.equal((await ok('/simulation/state')).runId,before);
  })
  await t.test('district rules and expanded network remain responsive under demand',async()=>{
    await ok('/simulation/scenario','POST',{name:'high_demand'});let config=await ok('/simulation/config');const rules=config.districtRules.map(r=>({...r,weight:r.district===2?1:0,medicalProbability:0}));await ok('/simulation/config','PUT',{interval:1,districtRules:rules});await ok('/simulation/speed','POST',{speed:20});await ok('/simulation/start','POST',{});let state=await until(s=>s.analytics.total>=10);assert.ok(state.incidents.every(i=>i.district===2&&i.type==='fire'));
    const latencies=[];for(let n=0;n<20;n++){const begin=performance.now();await ok('/simulation/state');latencies.push(performance.now()-begin)}const average=latencies.reduce((a,b)=>a+b,0)/latencies.length;assert.ok(average<500);console.log(`100-node live API average snapshot latency: ${average.toFixed(1)}ms`);await ok('/simulation/pause','POST',{});state=await ok('/simulation/state');const dispatch=state.activity.find(e=>e.code==='dispatch');assert.ok(dispatch.params.candidates.length>0);assert.ok(dispatch.params.roads.length>0);
  })
  await t.test('missing AI configuration leaves simulation functional',async()=>{
    const r=await request('/ai/chat','POST',{question:'Summarize'});assert.equal(r.status,503);assert.ok(r.body.error);assert.ok((await ok('/simulation/state')).city)
  })
  await t.test('SQLite retains previous run after server restart',async()=>{
    const state=await ok('/simulation/state');await until(async()=>true);let saved;for(let n=0;n<30;n++){saved=await ok('/history/'+state.runId);if(saved.revision===state.revision)break;await sleep(100)}assert.equal(saved.revision,state.revision)
    await stop();await start();const current=await ok('/simulation/state');assert.ok(current.runId>state.runId);assert.equal(current.time,0);assert.equal(current.incidents.length,0);const past=await ok('/history/'+state.runId);assert.deepEqual(past.incidents,state.incidents);assert.deepEqual(past.analytics,state.analytics)
  })
 }finally{await stop();await new Promise(resolve=>mockAI.close(resolve));await rm(dir,{recursive:true,force:true})}
})
