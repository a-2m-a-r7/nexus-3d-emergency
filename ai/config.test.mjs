import {test} from 'node:test'
import assert from 'node:assert/strict'
import {mkdtempSync,writeFileSync,rmSync,rmdirSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {aiConfig} from './config.mjs'
test('local server loads newly saved credentials without restart and respects environment overrides',()=>{
 const dir=mkdtempSync(join(tmpdir(),'nexus-ai-')),file=join(dir,'.env')
 try {
  assert.equal(aiConfig({},file).key,'')
  writeFileSync(file,'OPENAI_API_KEY="test-only"\nOPENAI_MODEL=test-model\n')
  assert.deepEqual(aiConfig({},file),{key:'test-only',model:'test-model'})
  writeFileSync(file,'OPENAI_API_KEY=updated-test-only\n')
  assert.equal(aiConfig({},file).key,'updated-test-only')
  assert.equal(aiConfig({OPENAI_API_KEY:'env-test-only'},file).key,'env-test-only')
 } finally {rmSync(file,{force:true});rmdirSync(dir)}
})
