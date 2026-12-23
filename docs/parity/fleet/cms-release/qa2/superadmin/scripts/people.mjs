// QA2: an operator suspends people; sessions end; last operator; removal ends a session; role editor; paging.
import {chrome,as,Http,sleep,check,tally} from './lib.mjs';import {readFileSync} from 'node:fs';import {execSync} from 'node:child_process';const {A,B}=JSON.parse(readFileSync('ids.json'));const db=q=>execSync('mysql -uroot -proot -h127.0.0.1 -N deservefirst_qa2_superadmin',{input:q}).toString().trim();
const op=new Http(),n=new Http();await op.login('op@example.com');await n.login('nora@example.com');await n.store(A.id);const sh=r=>r.s+' '+(r.e?.detail??r.t.slice(0,160));
const uid=e=>db(`select id from users where email='${e}@example.com'`);const b=await chrome();try{
const {t}=await as(b,'op@example.com');await t.go('/platform/users?q=invited');console.log((await t.text()).replace(/\n+/g,' | ').slice(100,900));await t.go('/platform/users');console.log(await t.js(`return [...document.querySelectorAll('button')].map(b=>(b.getAttribute('aria-label')||'')+'/'+b.innerText).join(' ; ')`));
const inv=new Http();await inv.login('invited@example.com');await inv.store(A.id);check('victim works',(await inv.get('/content/pages')).s===200);
await t.js(`const r=[...document.querySelectorAll('tr,li')].find(r=>/invited@/.test(r.innerText));[...r.querySelectorAll('button')].at(-1).setAttribute('data-hit','1')`);await t.js(`document.querySelector('[data-hit]').click()`);await sleep(900);console.log('DIALOG',await t.js(`return document.querySelector('dialog[open]')?.innerText`));await t.shot('op-suspend');
}catch(e){console.log('script',e.message)}finally{await b.close()}
const ps=(await op.get('/platform/users')).t.slice(0,500);console.log(ps);
