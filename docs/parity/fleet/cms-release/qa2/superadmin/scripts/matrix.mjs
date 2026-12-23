// QA2: every published API operation, tried by every person who must not use it.
import {Http,check,tally,sleep} from './lib.mjs';import {readFileSync} from 'node:fs';
const {A,B,N}=JSON.parse(readFileSync('ids.json'));const P={anon:new Http()};for(const w of ['op','nora','nadia','bella','cedric','adam']){P[w]=new Http(w);await P[w].login(w+'@example.com');P[w].perm=(await P[w].get('/auth/session')).d.permissions}
await P.nora.store(A.id);P.nora.perm=(await P.nora.get('/auth/session')).d.permissions;
const routes=(await P.op.get('/platform/routes')).d;const o=await P.op.get('/platform/openapi.json');const paths=(o.j.paths??o.d.paths);
const ops=Object.entries(paths).flatMap(([p,v])=>Object.entries(v).map(([m,d])=>({m:m.toUpperCase(),p:p.replace('/2026-01','').replace(/\{(\w+)\}/g,'00000000-0000-4000-8000-000000000000').replace(/:(\w+)/g,'00000000-0000-4000-8000-000000000000'),raw:p,d})));
const key=r=>r.method+' '+r.path.replace(/:\w+/g,'{}');const perm=new Map(routes.map(r=>[key(r),r.permission]));
console.log(ops.length,routes.length,JSON.stringify(ops.find(x=>x.m==='POST').d).slice(0,500));
const res={};let odd=[];const pub=[];
for(const op of ops){const need=op.d['x-permission']??op.d['x-deservefirst-permission']??perm.get(op.m+' '+op.raw.replace('/2026-01','').replace(/\{\w+\}/g,'{}'))??/`([a-zA-Z]+(?:\.[a-zA-Z]+)+)`/.exec(op.d.description??'')?.[1];
 const a=await P.anon.r(op.m,op.p,op.m==='GET'||op.m==='DELETE'?undefined:{});await sleep(55);(res['anon '+a.s]??=[]).push(op.m+' '+op.raw);
 for(const w of ['bella','cedric','adam','nora']){if(!need){(res[w+' noperm']??=[]).push(op.m+' '+op.raw);continue}if(P[w].perm.includes(need)){if(op.m!=='GET')continue;const x=await P[w].get(op.p);await sleep(15);(res[w+' allowed GET '+x.s+' '+(x.e?.code??'')]??=[]).push(op.raw+' '+(x.e?.detail??'').slice(0,60));continue}
  const x=await P[w].r(op.m,op.p,op.m==='GET'||op.m==='DELETE'?undefined:{});await sleep(15);(res[w+' DENIED '+x.s+' '+(x.e?.code??'')]??=[]).push(op.m+' '+op.raw+' ['+need+'] '+(x.e?.detail??'').slice(0,70))}}
for(const [k,v] of Object.entries(res)){console.log('\n## '+k+' '+v.length);const quiet=/anon 401|DENIED 403|DENIED 404|allowed GET (200|403|404)/.test(k);console.log((quiet?v.slice(0,4):v).join('\n'))}
