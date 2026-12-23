import {Http,check,link,PW,mails,sleep,tally} from './lib.mjs';import {writeFileSync} from 'node:fs';
const op=new Http('op'),n=new Http('nora'),nd=new Http('nadia');
console.log('op',(await op.login('op@example.com')).s,'nora',JSON.stringify((await n.login('nora@example.com')).d),(await nd.login('nadia@example.com')).s);
let s=await n.get('/auth/session');console.log(JSON.stringify(s.d).slice(0,1500));const A=s.d.stores[0];await n.store(A.id);
s=await n.get('/auth/session');console.log('scoped',s.d.storeId,s.d.roleKeys,s.d.permissions.length,s.d.permissions.join(' '));
const c=await n.post('/stores',{name:'Nora Second',handle:'nora-second'});console.log('second store',c.s,c.t.slice(0,300));const B=c.d;
await nd.store((await nd.get('/auth/session')).d.stores[0].id);const N=(await nd.get('/auth/session')).d.stores[0];
const u=await n.get('/auth/organization/users');console.log(JSON.stringify(u.d,null,1).slice(0,3500));
const role=(re)=>u.d.roles.find(r=>re.test(r.name)).id;
const inv=async(e,r,ids)=>{const x=await n.post('/auth/organization/invitations',{email:e,roleId:role(r),storeIds:ids});console.log('invite',e,x.s,x.e?.detail??'');return x};
await inv('bella@example.com',/^Blog author/,[A.id]);await inv('cedric@example.com',/^Content editor/,[A.id]);await inv('adam@example.com',/^Store admin/,[A.id]);
for(const [e,f,l] of [['bella','Bella','Auteur'],['cedric','Cédric','Éditeur'],['adam','Adam','Admin']]){const url=await link(e+'@example.com');const tok=new URL(url).searchParams.get('token');const pv=await n.get('/auth/invitations/preview?token='+tok);console.log(url.slice(0,60),JSON.stringify(pv.d));const a=await new Http().post('/auth/invitations/accept',{token:tok,password:PW,firstName:f,lastName:l,locale:e==='cedric'?'fr':'en'});console.log('accept',a.s,a.e?.detail??'');const r=await new Http().post('/auth/invitations/accept',{token:tok,password:PW});console.log('again',r.s,r.e?.detail)}
writeFileSync('ids.json',JSON.stringify({A,B,N}));
