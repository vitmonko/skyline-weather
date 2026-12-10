// Runs tests/unit.test.ts with Node: bundled by esbuild (installed with Vite), with the few browser globals the code touches.
import {build} from 'esbuild';
import {pathToFileURL} from 'node:url';
const outfile='node_modules/.cache/unit.test.cjs';
await build({entryPoints:['tests/unit.test.ts'],bundle:true,platform:'node',format:'cjs',outfile,logLevel:'warning'});
globalThis.localStorage={getItem:()=>null,setItem(){}};
globalThis.window=globalThis;
await import(pathToFileURL(outfile).href);
