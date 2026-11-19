// Run from the repository root against a paused/stopped local NEXUS server.
import {writeFile} from 'node:fs/promises'
const base=process.env.NEXUS_EVIDENCE_URL||'http://127.0.0.1:8080/api'
const get=async(path,body)=>{const response=await fetch(base+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});if(!response.ok)throw Error(`Evidence request failed: ${path} (${response.status})`);return response.json()}
const before=await get('/simulation/state')
if(before.status==='running')throw Error('Pause simulation before capturing isolated research evidence')
const results=[],csv=[]
for(const scenario of ['normal','simultaneous','main_closure','high_demand','isolated']){
 const result=await get('/benchmarks',{scenario,duration:180,interval:scenario==='high_demand'?3:6,seeds:[42,202,404],dynamicTraffic:true});results.push(result)
 const response=await fetch(`${base}/experiments/${result.experimentId}/csv`);if(!response.ok)throw Error('CSV export failed');const lines=(await response.text()).trimEnd().split('\n');csv.push(...(csv.length?lines.slice(1):lines))
}
const coverage=await get('/coverage',{budget:2,samples:60,seed:42,threshold:25})
const after=await get('/simulation/state');if(JSON.stringify(before)!==JSON.stringify(after))throw Error('Live state changed during evidence capture')
await writeFile('docs/nexus3-benchmark.json',JSON.stringify(results,null,2)+'\n')
await writeFile('docs/nexus3-benchmark.csv',csv.join('\n')+'\n')
await writeFile('docs/nexus3-coverage.json',JSON.stringify(coverage,null,2)+'\n')
console.log(JSON.stringify({scenarios:results.length,rows:results.reduce((n,r)=>n+r.rows.length,0),experimentIds:results.map(r=>r.experimentId),coverageExperimentId:coverage.experimentId,liveStateUnchanged:true}))
