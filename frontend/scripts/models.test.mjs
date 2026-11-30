import {test} from 'node:test'
import assert from 'node:assert/strict'
import {moduleUrl} from './load-ts.mjs'
const {validatePath,clipPolyline,displayRoute,vehicleRoutes,comparisonFraction,offsetPolyline}=await import(await moduleUrl('src/routeGeometry.ts'))
const {mergeState,eventText}=await import(await moduleUrl('src/types.ts'))
const {translate,messages}=await import(await moduleUrl('src/translations.ts'))
function fixture(){return {runId:1,revision:1,city:{layoutKey:'test',networkRevision:0,nodes:[{id:0,x:0,z:0},{id:1,x:8,z:0},{id:2,x:8,z:8}],roads:[{id:0,from:0,to:1,closed:false},{id:1,from:1,to:2,closed:false}]},vehicles:[],lastRoute:{id:1,reachable:true,nodes:[0,1,2],roads:[0,1],cost:8,eta:8,status:'ready'}}}
test('animation is a progressive prefix along real graph edges',()=>{const points=[[0,.33,0],[8,.33,0],[8,.33,8]];assert.deepEqual(clipPolyline(points,.25),[[0,.33,0],[4,.33,0]]);assert.deepEqual(clipPolyline(points,.75),[[0,.33,0],[8,.33,0],[8,.33,4]]);assert.deepEqual(clipPolyline(points,1),points);assert.equal(clipPolyline(points,.5).at(-1)[0],8)})
test('dispatch routes are visible without selection and coexist with a manual preview',()=>{
 const s=fixture();s.lastRoute=null;s.vehicles=[{id:1,incident:1,status:'en_route',route:[0,1,2],roads:[0,1],segment:0,progress:.5,x:4,z:0,reroutePending:false,routeVersion:1,routeCost:8,eta:4}];
 assert.deepEqual(displayRoute(s,null).points,[[4,.33,0],[8,.33,0],[8,.33,8]]);
 assert.equal(displayRoute(s,{kind:'road',id:0}).key,displayRoute(s,null).key);
 assert.equal(vehicleRoutes(s).length,1);
 s.lastRoute=fixture().lastRoute;assert.match(displayRoute(s,null).key,/:r1$/);assert.equal(vehicleRoutes(s).length,1);
 s.vehicles[0].status='on_scene';assert.equal(vehicleRoutes(s).length,0);
})
test('route geometry rejects missing, disconnected, or closed edges',()=>{const s=fixture();assert.ok(validatePath(s.city,[0,1,2],[0,1]));assert.equal(validatePath(s.city,[0,2],[0]),false);assert.equal(validatePath(s.city,[0,99],[0]),false);s.city.roads[1].closed=true;assert.equal(displayRoute(s,null).points.length,0);assert.equal(validatePath(s.city,[0,1],[99]),false)})
test('comparison orders real alternatives with the selected shortest route last and removes closed options',()=>{
 const s=fixture();s.city.nodes.push({id:3,x:0,z:8});s.city.roads.push({id:2,from:0,to:3,closed:false},{id:3,from:3,to:2,closed:false});s.lastRoute.alternatives=[{reachable:true,nodes:[0,1,2],roads:[0,1],cost:8},{reachable:true,nodes:[0,3,2],roads:[2,3],cost:10}];
 const model=displayRoute(s,null);assert.deepEqual(model.alternatives.map(p=>p.cost),[10,8]);assert.equal(model.alternatives.at(-1).selected,true);
 s.city.roads[2].closed=true;assert.equal(displayRoute(s,null).alternatives.length,1);
 assert.equal(comparisonFraction({planning:{remaining:0,duration:4}}),1);assert.equal(comparisonFraction({planning:{remaining:4,duration:4}}),0);
})
test('only an already-entered closed edge can be visualized as a warning',()=>{const s=fixture();s.city.roads[0].closed=true;s.vehicles=[{id:1,incident:1,status:'en_route',route:[0,1,2],roads:[0,1],segment:0,progress:.5,x:4,z:0,reroutePending:true,routeVersion:1,routeCost:8,eta:8}];const route=displayRoute(s,{kind:'vehicle',id:1});assert.equal(route.warning,true);assert.deepEqual(route.points,[[4,.33,0],[8,.33,0]]);assert.deepEqual(route.roads,[0]);assert.equal(route.cost,null);s.vehicles[0].progress=0;assert.equal(displayRoute(s,{kind:'vehicle',id:1}).points.length,0)})
test('unchanged graphs are reused but new runs never reuse stale road closures',()=>{const a=fixture(),b=fixture();b.revision=2;assert.equal(mergeState(a,b).city,a.city);const c=fixture();c.runId=2;c.city.roads[0].closed=true;assert.notEqual(mergeState(a,c).city,a.city);assert.equal(c.city.roads[0].closed,true);const stale=fixture();stale.revision=0;assert.equal(mergeState(a,stale),a)})
test('translations cover both languages without changing domain IDs or event data',()=>{for(const pair of Object.values(messages)){assert.equal(pair.length,2);assert.ok(pair.every(s=>s.length>0))}const e={id:1,time:0,kind:'dispatch',code:'dispatch',entity:7,params:{unit:2,incident:7,cost:12}};const before=JSON.stringify(e);const result=eventText(e,(key,params)=>translate('ar',key,params));assert.match(result,/#7/);assert.match(result,/الوحدة/);assert.equal(JSON.stringify(e),before);assert.notEqual(translate('en','nav.live'),translate('ar','nav.live'))})
test('return trips draw without an incident and blocked returns have no false valid line',()=>{const s=fixture();s.lastRoute=null;s.vehicles=[{id:1,incident:-1,returning:true,status:'returning',route:[0,1,2],roads:[0,1],segment:0,progress:.5,x:4,z:0,reroutePending:false,routeVersion:1,routeCost:8,eta:4}];assert.equal(vehicleRoutes(s).length,1);assert.equal(displayRoute(s,null).points.length,3);s.vehicles[0].status='return_blocked';assert.equal(displayRoute(s,null).points.length,0)})
test('station availability follows confirmed network revision rather than stale layout reuse',()=>{const a=fixture(),b=fixture();a.city.stations=[{id:0,available:true}];b.city.stations=[{id:0,available:false}];b.city.networkRevision=1;b.revision=2;assert.equal(mergeState(a,b).city.stations[0].available,false);assert.equal(b.city.nodes,a.city.nodes)})

test('new cloud container epochs accept fresh counters while same-epoch stale snapshots remain rejected',()=>{const old=fixture(),fresh=fixture();old.runId=100;old.revision=999;old.cloud={session:'old',ephemeral:true};fresh.cloud={session:'new',ephemeral:true};assert.equal(mergeState(old,fresh),fresh);fresh.cloud.session='old';assert.equal(mergeState(old,fresh),old)})
test('displayRoute prioritizes a departing dispatched unit over an already en_route unit',()=>{
 const s=fixture();s.lastRoute=null;
 s.vehicles=[
  {id:1,incident:1,status:'en_route',route:[0,1,2],roads:[0,1],segment:0,progress:.5,x:4,z:0,reroutePending:false,routeVersion:1,routeCost:8,eta:4},
  {id:2,incident:2,status:'dispatched',route:[0,1,2],roads:[0,1],segment:0,progress:0,x:0,z:0,reroutePending:false,routeVersion:1,routeCost:8,eta:8,planningRemaining:3,planningDuration:4,alternatives:[{reachable:true,nodes:[0,1,2],roads:[0,1],cost:8}]}
 ];
 const route=displayRoute(s,null,false);
 assert.equal(route.status,'dispatched');
 assert.equal(route.planning.remaining,3);
})
test('offsetPolyline separates interior ghost corners while anchoring start and destination',()=>{
 const base=[[0,0.37,0],[8,0.37,0],[8,0.37,8]];
 const shifted=offsetPolyline(base,0.42);
 assert.deepEqual(shifted[0],base[0]);
 assert.deepEqual(shifted[2],base[2]);
 assert.notDeepEqual(shifted[1],base[1]);
})
