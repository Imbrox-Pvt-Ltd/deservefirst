// QA2: first-round S2 (dashboard), S4, S6, L3, L4.
import {chrome,as,Http,sleep,check,tally} from './lib.mjs';import {readFileSync} from 'node:fs';import {execSync} from 'node:child_process';const {A,B}=JSON.parse(readFileSync('ids.json'));const db=q=>execSync('mysql -uroot -proot -h127.0.0.1 -N deservefirst_qa2_superadmin',{input:q}).toString().trim();const sh=r=>r.s+' '+(r.e?.detail??r.t.slice(0,180));const one=s=>(s??'').replace(/\n+/g,' | ');
const op=new Http(),n=new Http(),be=new Http();await op.login('op@example.com');await n.login('nora@example.com');await n.store(A.id);await be.login('bella@example.com');const st=async id=>(await op.get('/platform/module-states')).d.find(x=>x.moduleId===id);const set=async(id,releaseState,x={})=>op.put('/platform/module-states/'+id,{releaseState,reason:'QA2 round one',expectedVersion:(await st(id)).version,...x});
const pid=(await be.get('/partners')).d[0].id;const b=await chrome();try{const {t}=await as(b,'bella@example.com');for(const u of ['','/apps','/stores','/catalogs','/apps/x']){await t.go(`/dashboard/${pid}${u}`);console.log('S2',u||'/',t.status(),(await t.url()).slice(21,90),one(await t.text()).slice(-330))}
// S4 undecided module with a list
console.log('undecided:',(await op.get('/platform/module-states')).d.filter(m=>!m.decided).map(m=>m.moduleId).join());
// S6
console.log('apps public',sh(await set('apps','public')));const own=await n.r('PUT','/platform/store-modules/apps',{enabled:false});console.log('owner turns apps off',sh(own));const own2=await n.post('/platform/store-modules/apps',{enabled:false});console.log('or',sh(own2));
console.log('L3',sh(await be.store(A.id)),sh(await n.get('/catalog/products')),'|',sh(await n.get('/orders/orders')));console.log('back',sh(await set('apps','off')));
}finally{await b.close()}tally()
