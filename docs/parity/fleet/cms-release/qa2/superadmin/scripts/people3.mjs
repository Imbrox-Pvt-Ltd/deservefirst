import {chrome,as,Http,sleep,check,tally,PW,link} from './lib.mjs';import {readFileSync} from 'node:fs';import {execSync} from 'node:child_process';const {A,B}=JSON.parse(readFileSync('ids.json'));const db=q=>execSync('mysql -uroot -proot -h127.0.0.1 -N deservefirst_qa2_superadmin',{input:q}).toString().trim();
const sh=r=>r.s+' '+(r.e?.detail??r.t.slice(0,160));const uid=e=>db(`select id from users where email='${e}@example.com'`);const O='/auth/organization';
const op=new Http(),n=new Http();await op.login('op@example.com');await n.login('nora@example.com');await n.store(A.id);
const v=new Http();
// HTTP limits
const paths=['suspend','reactivate'];for(const [w,h] of [['owner',n]])for(const a of paths){const r=await h.post(`/platform/users/${uid('bella')}/suspension`,{suspend:a==='suspend',reason:'x'});check(w+' '+a,r.s===403||r.s===404,sh(r))}
let r=await op.post(`/platform/users/${uid('op')}/suspension`,{suspend:true,reason:'me'});check('an operator cannot suspend himself',r.s>=400,sh(r));
// two operators suspend each other at once, op3 out of the way
const o2=new Http();await o2.login('op2@example.com');console.log('op3',sh(await op.post(`/platform/users/${uid('op3')}/suspension`,{suspend:true,reason:'test'})));const rr=await Promise.all([op.post(`/platform/users/${uid('op2')}/suspension`,{suspend:true,reason:'race'}),o2.post(`/platform/users/${uid('op')}/suspension`,{suspend:true,reason:'race'})]);console.log('at once',rr.map(sh));const alive=db(`select count(*) from users where status='active' and email in ('op@example.com','op2@example.com','op3@example.com')`);check('an operator is left',+alive>=1,alive);
db(`update users set status='active' where email in ('op@example.com','op2@example.com','op3@example.com')`);
// removal ends the session
await v.login('invited@example.com');await v.store(A.id);r=await n.post(`${O}/members/${uid('invited')}/remove`);console.log('remove',sh(r));r=await v.get('/content/pages');check('removed person is out at once',r.s!==200,sh(r));
// role editor
for(const [nm,pm] of [['x'.repeat(300),['content.read']],['   ',['content.read']],['Blog author',['content.read']],['Ops',['platform.users.manage']],['Ghost',['no.such.permission']],['None',[]],['<b>Rôle 🎉</b>',['content.read']],['<b>Rôle 🎉</b>',['content.read']]]){r=await n.post(O+'/roles',{name:nm,permissions:pm});console.log('role',nm.slice(0,14),pm[0],sh(r));check('role never 500 '+nm.slice(0,6),r.s<500)}
r=await n.get(O+'/roles');const mgr=(r.d.roles??r.d).find(x=>x.name==='Store manager');console.log('delete a role in use',sh(await n.post(`${O}/roles/${mgr?.id}/delete`)));
// double invitation
const i=await Promise.all([1,2,3].map(()=>n.post(O+'/invitations',{email:'twice@example.com',roleId:'ready-made:blog-author',storeIds:[A.id]})));console.log('three at once',i.map(sh));console.log('invited rows',JSON.stringify((await n.get(O+'/invitations')).d).match(/twice@/g)?.length);r=await n.post(O+'/invitations',{email:'busy@example.com',roleId:'ready-made:blog-author',storeIds:[A.id]});console.log('busy',sh(r));r=await n.post(O+'/invitations',{email:'bella@example.com',roleId:'ready-made:blog-author',storeIds:[A.id]});console.log('already here',sh(r));
tally()
