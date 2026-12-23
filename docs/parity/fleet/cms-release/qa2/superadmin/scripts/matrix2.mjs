// QA2: every published API operation sent as each person with empty bodies and unknown ids; prints whatever was not refused.
import {Http,sleep} from './lib.mjs';import {readFileSync} from 'node:fs';
const {A}=JSON.parse(readFileSync('ids.json'));const Z='00000000-0000-4000-8000-000000000000';const op=new Http();await op.login('op@example.com');
const o=await op.get('/platform/openapi.json');const paths=o.j.paths??o.d.paths;const ops=Object.entries(paths).flatMap(([p,v])=>Object.keys(v).map(m=>({m:m.toUpperCase(),p:p.replace('/2026-01','').replace(/\{\w+\}/g,Z),raw:p.replace('/2026-01','')})));
for(const w of process.argv.slice(2)){const h=new Http(w);if(w!=='anon')await h.login(w+'@example.com');const g={};for(const x of ops){if(/switch-store|logout|\/auth\/me$/.test(x.raw))continue;const r=await h.r(x.m,x.p,/GET|DELETE/.test(x.m)?undefined:{});await sleep(45);(g[r.s+' '+(r.e?.code??'')]??=[]).push(x.m+' '+x.raw+(r.s===403||r.s===404?'':'  '+(r.e?.detail??JSON.stringify(r.d)??'').slice(0,90)))}
 console.log('\n######## '+w);for(const [k,v] of Object.entries(g).sort()){console.log('## '+k+' '+v.length);if(!/^(403|401)/.test(k))console.log(v.join('\n'))}}
