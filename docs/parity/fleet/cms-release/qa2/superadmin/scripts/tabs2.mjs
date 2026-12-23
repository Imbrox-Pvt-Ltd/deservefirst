import {chrome,as,Http,sleep,WEB,check,tally,PW} from './lib.mjs';import {readFileSync} from 'node:fs';const {A,B,N}=JSON.parse(readFileSync('ids.json'));
const b=await chrome();const main=async t=>(await t.js(`return (document.querySelector('main')||document.body).innerText`)).replace(/\n+/g,'\n');
try{const {t,p,http}=await as(b,'nora@example.com',{store:A.id});console.log('verified?',(await http.get('/auth/me')).d.emailVerified);
const title=async(x,v)=>{const id=await x.js(`const e=[...document.querySelectorAll('input')].find(e=>/^title/i.test(e.labels?.[0]?.innerText||''));return e?.id`);await x.fill('#'+id.replace(/([^\w-])/g,'\\$1'),v)};
await t.go(`/store/${A.handle}/pages/new`);await title(t,'Tab one page');const u=await p.tab();await u.go(`/store/${B.handle}`);await t.click('Save');await sleep(1500);console.log((await main(t)).match(/Could not save[\s\S]{0,300}/)?.[0]);await t.shot('tab-refused');
const w=await p.tab();await w.go(`/store/${A.handle}`);await t.click('Save');await sleep(1800);console.log('after opening the store in another tab:',await t.url(),(await main(t)).slice(0,200));check('retry saves and kept the text',/\/pages\/[0-9a-f-]{36}/.test(await t.url()));
// settings, menu etc in a stale tab
await t.go(`/store/${A.handle}/settings/general`);await u.go(`/store/${B.handle}`);const nm=await t.js(`return [...document.querySelectorAll('input')].find(e=>/store name/i.test(e.labels?.[0]?.innerText||'')).id`);await t.fill('#'+nm.replace(/([^\w-])/g,'\\$1'),'RENAMED BY TAB ONE');await t.click('Save',undefined,0);await sleep(1500);console.log((await main(t)).slice(0,900).match(/(Could not|You are|another store)[^\n]*/g));await http.store(B.id);console.log('B name',(await http.get('/auth/store-profile')).d.name);await http.store(A.id);console.log('A name',(await http.get('/auth/store-profile')).d.name);
// staff screen in stale tab: remove a person
await t.go(`/store/${A.handle}/content/articles`);await u.go(`/store/${B.handle}`);await t.js('location.reload()');await sleep(2500);console.log('reload in tab one lands on',await t.url());
// client nav in a stale tab shows whose data?
await u.go(`/store/${B.handle}`);await t.click(/^Pages$|^Menus$/,'a').catch(e=>console.log(e.message));await sleep(2000);console.log('client nav',await t.url(),(await main(t)).slice(0,250));
}finally{await b.close()}tally()
