// Runs tests/unit.test.ts with Node: bundled by esbuild (installed with Vite), with the few browser globals the code touches.
import {build} from 'esbuild';
import {pathToFileURL} from 'node:url';
const outfile='node_modules/.cache/unit.test.cjs';
await build({entryPoints:['tests/unit.test.ts'],bundle:true,platform:'node',format:'cjs',outfile,logLevel:'warning'});
globalThis.localStorage={getItem:()=>null,setItem(){}};
globalThis.window=globalThis;
// Service-worker fixtures first: the unit bundle exits the process when it finishes.
const {runSwTests}=await import('../tests/sw.test.mjs');
let swFails=0;await runSwTests((c,m)=>{console.log((c?'PASS ':'FAIL ')+m);if(!c)swFails++;});
if(swFails){console.log(swFails+' FAILED (service worker)');process.exit(1);}
await import(pathToFileURL(outfile).href);
