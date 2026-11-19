import ts from 'typescript'
import {readFile} from 'node:fs/promises'
import {dirname,resolve,extname} from 'node:path'
const cache=new Map()
export async function moduleUrl(file){file=resolve(file);if(cache.has(file))return cache.get(file);const input=await readFile(file,'utf8');let code=ts.transpileModule(input,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;for(const match of [...code.matchAll(/from\s+['"](\.[^'"]+)['"]/g)]){const spec=match[1],dependency=resolve(dirname(file),extname(spec)?spec:spec+'.ts');code=code.replace(match[0],`from '${await moduleUrl(dependency)}'`)}const url='data:text/javascript;base64,'+Buffer.from(code).toString('base64');cache.set(file,url);return url}
