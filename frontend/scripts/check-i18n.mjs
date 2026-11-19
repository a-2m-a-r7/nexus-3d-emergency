import ts from 'typescript'
import {readFile,readdir} from 'node:fs/promises'
import {resolve} from 'node:path'
import {moduleUrl} from './load-ts.mjs'
const {messages}=await import(await moduleUrl('src/translations.ts'))
const errors=[]
const placeholders=s=>[...s.matchAll(/\{(\w+)\}/g)].map(m=>m[1]).sort().join(',')
for(const [key,pair] of Object.entries(messages)){if(pair.length!==2||pair.some(s=>typeof s!=='string'||!s.trim()))errors.push(key+': empty language entry');if(placeholders(pair[0])!==placeholders(pair[1]))errors.push(key+': mismatched placeholders')}
const properNames=new Set(['NEXUS','NX','EN','العربية'])
for(const file of await readdir('src'))if(file.endsWith('.tsx')){const path=resolve('src',file),source=ts.createSourceFile(path,await readFile(path,'utf8'),ts.ScriptTarget.Latest,true,ts.ScriptKind.TSX);function visit(node){if(ts.isJsxText(node)){const text=node.text.trim();if(/[A-Za-z]{2}|[\u0600-\u06ff]/.test(text)&&!properNames.has(text))errors.push(file+': hardcoded JSX text '+text)}if(ts.isJsxAttribute(node)&&['title','aria-label','placeholder'].includes(node.name.getText(source))&&node.initializer&&ts.isStringLiteral(node.initializer)&&!properNames.has(node.initializer.text))errors.push(file+': hardcoded accessible label '+node.initializer.text);if(ts.isCallExpression(node)&&ts.isIdentifier(node.expression)&&node.expression.text==='t'&&node.arguments[0]&&ts.isStringLiteral(node.arguments[0])&&!messages[node.arguments[0].text])errors.push(file+': missing key '+node.arguments[0].text);ts.forEachChild(node,visit)}visit(source)}
for(const status of ['running','paused','stopped','pending','assigned','dispatched','en_route','on_scene','resolved','cancelled','available','blocked','open','closed','ready','unreachable','rerouting'])if(!messages['status.'+status])errors.push('Missing domain status '+status)
if(errors.length){console.error(errors.join('\n'));process.exit(1)}console.log(`${Object.keys(messages).length} bilingual keys validated; placeholders and JSX labels complete.`)
