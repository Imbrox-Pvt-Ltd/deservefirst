import {Http,check,tally} from './lib.mjs';import {readFileSync} from 'node:fs';
const {A,B,N}=JSON.parse(readFileSync('ids.json'));const P={};for(const w of ['op','nora','nadia','bella','cedric','adam']){P[w]=new Http(w);await P[w].login(w+'@example.com')}
P.anon=new Http();
await P.nora.store(A.id);const roles=(await P.nora.get('/auth/organization/roles')).d;const m=roles.roles.find(r=>/manager/.test(r.name));
if(!m.permissions.includes('content.read')){const x=await P.nora.post('/auth/organization/roles/'+m.id,{name:m.name,description:m.description,permissions:[...m.permissions,'content.read','content.manage','content.publish']});console.log('widen',x.s,x.e?.detail)}
await P.adam.login('adam@example.com');
const r=await P.op.get('/platform/routes');console.log(r.s,JSON.stringify(r.d).slice(0,600));
const o=await P.op.get('/platform/openapi.json');const paths=(o.j.paths??o.d.paths);const ops=Object.entries(paths).flatMap(([p,v])=>Object.entries(v).map(([m,d])=>({m,p,d})));console.log(ops.length,JSON.stringify(ops[5]).slice(0,700));
for(const w of ['nora','adam','bella','anon']){const x=await P[w].get('/platform/openapi.json');const y=await P[w].get('/platform/routes');const z=await P[w].get('/platform/permissions');console.log(w,x.s,y.s,z.s)}
tally()
