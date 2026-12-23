/** QA round 2 - shared client. Usage: import {login,call,pub} */
export const API=process.env.QA_API??'http://127.0.0.1:6122', V='/2026-01';
import http from 'node:http'; import {writeFileSync,readFileSync,existsSync} from 'node:fs';
const jarFile=n=>`${process.env.Q}/jar-${n}.json`;
export async function login(email,password='a-perfectly-fine-passphrase',name=email.split('@')[0]){
  const f=jarFile(name); let cookie=existsSync(f)?JSON.parse(readFileSync(f)).cookie:null;
  const s={name,cookie}; if(cookie){const r=await call(s,'GET','/auth/session'); if(r.body?.data?.userId) return s;}
  const r=await fetch(API+V+'/auth/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email,password})});
  const t=await r.text(); if(!r.ok) throw new Error('login '+r.status+' '+t);
  s.cookie=r.headers.getSetCookie().map(c=>c.split(';')[0]).join('; '); save(s); return s;}
export function save(s){writeFileSync(jarFile(s.name),JSON.stringify({cookie:s.cookie}));}
export async function call(s,method,path,body,headers={}){
  const r=await fetch(API+(path.startsWith('/2026')?path:V+path),{method,headers:{...(body!==undefined?{'content-type':'application/json'}:{}),cookie:s?.cookie??'',...headers},body:body===undefined?undefined:JSON.stringify(body)});
  const set=r.headers.getSetCookie(); if(set.length&&s){const m=new Map((s.cookie??'').split('; ').filter(Boolean).map(c=>[c.split('=')[0],c]));for(const c of set){const v=c.split(';')[0];m.set(v.split('=')[0],v);}s.cookie=[...m.values()].join('; ');save(s);}
  const t=await r.text(); let b; try{b=JSON.parse(t)}catch{b=t} return {status:r.status,body:b,headers:r.headers};}
/** A visitor's request, by host name. */
export function pub(host,path,{method='GET',headers={},body}={}){return new Promise((ok,no)=>{const q=http.request({host:'127.0.0.1',port:Number(new URL(API).port),path,method,headers:{host:host.includes('.')?host:`${host}.localhost:6122`,...headers}},r=>{const c=[];r.on('data',d=>c.push(d));r.on('end',()=>{const buf=Buffer.concat(c);ok({status:r.statusCode,headers:r.headers,buf,text:buf.toString()})})});q.on('error',no);if(body)q.write(body);q.end();});}
/** The seeded owner, scoped to one store, in a cookie jar of its own. */
export async function seat(h){const s=await login(process.env.QA_USER??'dev@acme.test',undefined,'st-'+h); const d=(await call(s,'GET','/auth/session')).body.data; const st=d.stores.find(x=>x.handle===h); if(d.storeId!==st.id) await call(s,'POST','/auth/switch-store',{storeId:st.id}); s.store=st.id; s.must=async(...a)=>{const r=await call(s,...a); if(r.status>=300) throw new Error(a.slice(0,2).join(' ')+' '+r.status+' '+JSON.stringify(r.body).slice(0,500)); return r.body.data}; return s;}
