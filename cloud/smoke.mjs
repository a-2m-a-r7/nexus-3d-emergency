import assert from 'node:assert/strict'
const base=process.env.NEXUS_CLOUD_TEST_URL||'http://127.0.0.1:15176'
function visitor(){let cookie='';return async(path,method='GET',input)=>{const r=await fetch(base+path,{method,headers:{'Content-Type':'application/json',...(cookie?{cookie}:{})},body:input===undefined?undefined:JSON.stringify(input)});const set=r.headers.get('set-cookie');if(set)cookie=set.split(';')[0];const value=await r.json();assert.equal(r.status,200,JSON.stringify(value));return value}}
const a=visitor(),b=visitor(),first=await a('/api/simulation/state'),second=await b('/api/simulation/state')
assert.notEqual(first.cloud.session,second.cloud.session);assert.equal(first.cloud.ephemeral,true)
await a('/api/simulation/config','PUT',{automatic:false,routePreviewSeconds:0})
await a('/api/incidents','POST',{node:1,type:'medical',severity:1,service:1})
assert.equal((await a('/api/simulation/state')).incidents.length,1)
assert.equal((await b('/api/simulation/state')).incidents.length,0)
const route=await a('/api/routes/calculate','POST',{from:0,to:98});assert.equal(route.reachable,true);assert.ok(route.alternatives.length>1)
const study=await a('/api/benchmarks','POST',{duration:20,seeds:[42]});assert.equal(study.rows.length,2)
assert.equal((await a('/api/simulation/state')).incidents.length,1)
assert.equal((await b('/api/simulation/state')).incidents.length,0)
assert.equal((await fetch(base+'/')).status,200)
assert.equal((await fetch(base+'/%2e%2e%5c.env')).status,403)
console.log(JSON.stringify({cloudSmoke:'passed',visitorsIsolated:true,cppRouting:true,experimentIsolation:true,ephemeralNotice:true,frontend:true,traversalBlocked:true}))
