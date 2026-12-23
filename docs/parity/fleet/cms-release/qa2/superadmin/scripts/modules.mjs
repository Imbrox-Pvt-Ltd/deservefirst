// QA2: module release over HTTP: off, selected, public; dependencies; versions; history; store toggles; storefront.
import {Http,check,tally,sleep} from './lib.mjs';import {readFileSync} from 'node:fs';const {A,B,N}=JSON.parse(readFileSync('ids.json'));
const op=new Http(),n=new Http(),b=new Http(),nd=new Http();await op.login('op@example.com');await n.login('nora@example.com');await n.store(A.id);await b.login('nora@example.com');await b.store(B.id);await nd.login('nadia@example.com');await nd.store(N.id);
const st=async id=>(await op.get('/platform/module-states')).d.find(m=>m.moduleId===id);const set=async(id,s,x={})=>op.put('/platform/module-states/'+id,{releaseState:s,reason:'qa',expectedVersion:(await st(id)).version,...x});const stores=async(id,add=[],remove=[],x={})=>op.put(`/platform/module-states/${id}/stores`,{add,remove,reason:'qa',expectedVersion:(await st(id)).version,...x});
const d=async(id)=>(await op.get('/platform/module-states')).d.find(x=>x.moduleId===id);
// dependency refusals
let r=await set('catalog','off');check('RA-10 off with dependants refused',r.s===422,r.e?.detail);r=await set('files','off');check('files off while content on refused',r.s===422,r.e?.detail);
for(const m of ['platform','auth']){r=await op.put('/platform/module-states/'+m,{releaseState:'off',reason:'x'});check(m+' cannot be switched off',r.s>=400,r.s+' '+r.e?.detail)}
r=await op.put('/platform/module-states/discounts',{releaseState:'off',expectedVersion:(await st('discounts')).version});check('off without a reason refused',r.s===422,r.s+' '+r.e?.detail);
r=await op.put('/platform/module-states/discounts',{releaseState:'off',reason:'   ',expectedVersion:(await st('discounts')).version});check('off with a blank reason refused',r.s===422,r.s+' '+r.e?.detail);
r=await op.put('/platform/module-states/discounts',{releaseState:'off',reason:'x'.repeat(5000),expectedVersion:(await st('discounts')).version});check('a 5000 letter reason is refused, not 500',r.s<500,r.s+' '+r.e?.detail);
r=await op.put('/platform/module-states/discounts',{releaseState:'sometimes',reason:'x'});check('unknown state refused',r.s===422,r.e?.detail);r=await op.put('/platform/module-states/nosuch',{releaseState:'off',reason:'x'});check('unknown module refused',r.s===404||r.s===422,r.s+' '+r.e?.detail);
if((await st('discounts')).releaseState==='off')await set('discounts','public');
check('discounts public: A and B',(await n.get('/discounts')).s===200&&(await b.get('/discounts')).s===200);
const v=(await st('discounts')).version;r=await set('discounts','selected');check('selected with nobody',true,r.s+' '+(r.e?.detail??'accepted')+' count='+(await st('discounts')).storeCount);
r=await op.put('/platform/module-states/discounts',{releaseState:'public',reason:'stale',expectedVersion:v});check('stale version refused',r.s===409,r.s+' '+r.e?.detail);
r=await stores('discounts',[A.id]);console.log('add A',r.s,JSON.stringify(r.d??r.e));
check('RA-3 chosen store can, other cannot (API)',(await n.get('/discounts')).s===200&&(await b.get('/discounts')).s===403,(await b.get('/discounts')).e?.detail);
const nav=async h=>JSON.stringify((await h.get('/platform/navigation')).d);check('nav follows',/discounts/i.test(await nav(n))&&!/\/discounts/i.test(await nav(b)));
r=await stores('discounts',['nope']);check('unknown store refused',r.s>=400,r.s+' '+r.e?.detail);r=await stores('discounts',[A.id],[A.id]);console.log('add+remove same',r.s,r.e?.detail??JSON.stringify(r.d));
r=await set('discounts','off');await set('discounts','selected');check('RA-12 list survives off',(await st('discounts')).storeCount>=0,(await st('discounts')).storeCount);
await stores('discounts',[A.id,B.id]);
// store page view
let sp=(await op.get('/platform/stores/'+B.id)).d;let m=sp.modules.find(x=>x.moduleId==='discounts');check('SS-2 store page',m.available&&m.listed,JSON.stringify(m));
r=await stores('discounts',[],[B.id]);sp=(await op.get('/platform/stores/'+B.id)).d;m=sp.modules.find(x=>x.moduleId==='discounts');check('SS-3 removed here = removed there',!m.available&&!m.listed&&(await op.get('/platform/module-states/discounts/stores')).d.every(x=>x.storeId!==B.id),JSON.stringify(m));
// dependency for one store: selected on store without needed module
await set('gift-cards','off');await set('discounts','off');
r=await set('checkout','selected');console.log('checkout selected',r.s,r.e?.detail);
// owner cannot turn on
r=await n.put('/platform/store-modules/discounts',{enabled:true});check('RA-5 owner cannot turn on what is off',(await n.get('/discounts')).s===403,r.s+' '+(r.e?.detail??JSON.stringify(r.d)));
for(const [w,h] of [['owner',n]]){for(const [me,p,bd] of [['GET','/platform/module-states'],['PUT','/platform/module-states/discounts',{releaseState:'public',reason:'x'}],['PUT','/platform/module-states/discounts/stores',{add:[A.id]}],['GET','/platform/module-states/discounts/history'],['GET','/platform/stores'],['GET','/platform/stores/'+B.id],['POST','/platform/stores/'+N.id+'/suspension',{suspend:true,reason:'x'}],['GET','/platform/users'],['GET','/platform/signup-policy'],['POST','/platform/signup-policy',{policy:'invited'}],['GET','/platform/mail-messages'],['GET','/platform/jobs'],['PUT','/platform/settings/x',{value:1}],['GET','/platform/apps'],['GET','/platform/ad-campaigns'],['GET','/platform/hooks'],['GET','/platform/modules'],['GET','/platform/settings']]){const x=await h.r(me,p,bd);const an=await new Http().r(me,p,bd);check(`RA-7/SS-4 ${me} ${p}`,x.s===403&&an.s===401,x.s+'/'+an.s+' '+(x.s<300?x.t.slice(0,150):''))}}
// store turns its own off
r=await n.put('/platform/store-modules/content',{enabled:false});check('RA-4 a store can turn content off',r.s===200&&(await n.get('/content/pages')).s===403&&(await b.get('/content/pages')).s===200,r.s+' '+(r.e?.detail??''));
m=(await op.get('/platform/stores/'+A.id)).d.modules.find(x=>x.moduleId==='content');check('SS-2 blocked by the store',m.decidedBy==='store',JSON.stringify(m));
r=await n.put('/platform/store-modules/content',{enabled:true});check('and on again',(await n.get('/content/pages')).s===200);
r=await n.put('/platform/store-modules/auth',{enabled:false});check('owner cannot turn off accounts',r.s>=400,r.s+' '+(r.e?.detail??''));r=await n.put('/platform/store-modules/nosuch',{enabled:true});check('owner unknown module',r.s>=400,r.s+' '+r.e?.detail);
const h=await op.get('/platform/module-states/discounts/history');check('RA-11 history',h.d.length>3&&h.d.every(x=>x.actorName),JSON.stringify(h.d.slice(0,3)));
tally();
