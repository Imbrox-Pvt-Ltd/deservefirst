// QA2: one browser, two stores, two tabs; the session cookie; name and language.
import {chrome,as,Http,sleep,WEB,check,tally,PW} from './lib.mjs';import {readFileSync} from 'node:fs';const {A,B,N}=JSON.parse(readFileSync('ids.json'));
const b=await chrome();const main=async t=>(await t.js(`return (document.querySelector('main')||document.body).innerText`)).replace(/\n+/g,'\n');
try{const {t,p,http}=await as(b,'nora@example.com',{store:A.id});const u=await p.tab();const mk=async(x,h,title)=>{await x.go(`/store/${h}/pages/new`);const id=await x.js(`const e=[...document.querySelectorAll('input[type=text],input:not([type])')].find(e=>/title/i.test(e.labels?.[0]?.innerText||''));return e?.id`);await x.fill('#'+id.replace(/([^\w-])/g,'\\$1'),title)};
await mk(t,A.handle,'Tab one page');await mk(u,B.handle,'Tab two page');
await t.click('Save');await sleep(1800);console.log('T1',await t.url(),(await main(t)).slice(0,300));await t.shot('tab1');await u.click('Save');await sleep(1800);console.log('T2',await u.url(),(await main(u)).slice(0,300));await u.shot('tab2');
const has=async(s,re)=>{await http.store(s);return re.test((await http.get('/content/pages')).t)};console.log({A1:await has(A.id,/Tab one/),A2:await has(A.id,/Tab two/),B1:await has(B.id,/Tab one/),B2:await has(B.id,/Tab two/)});
check('nothing saved in the wrong store',!(await has(A.id,/Tab two/))&&!(await has(B.id,/Tab one/)));check('both saved in their own store',await has(A.id,/Tab one/)&&await has(B.id,/Tab two/));
// lists side by side, client navigation in the first tab
await t.go(`/store/${A.handle}/pages`);await u.go(`/store/${B.handle}/pages`);await t.click(/^Blog posts/,'a').catch(()=>{});await sleep(1500);console.log('T1 nav',await t.url(),(await main(t)).slice(0,400));await t.go(`/store/${A.handle}/pages`);console.log('T1 pages',/Tab one/.test(await main(t)),/Tab two/.test(await main(t)));
// cookie
const cs=await p.cookies();console.log(cs.map(c=>`${c.name} secure=${c.secure} http=${c.httpOnly} ${c.sameSite} ${c.path} exp=${c.expires}`));
// a planted old-name cookie is ignored
const q=await b.person('en');const val=cs.find(c=>/session/.test(c.name)).value;await q.setCookies([{name:'df_session',value:val,url:WEB,path:'/'}]);const x=await q.tab();await x.go('/store/'+A.handle);check('the former cookie name opens nothing',/lookup/.test(await x.url()),await x.url());
// language and name
await t.go('/account');console.log((await t.fields()).join('\n'));
}finally{await b.close()}tally()
