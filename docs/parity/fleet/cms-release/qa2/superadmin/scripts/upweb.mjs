// QA2: the upgraded installation as its people see it.
import {chrome,as,Http,sleep,check,tally,signIn,PW} from './lib.mjs';const b=await chrome();try{
const p=await b.person('en');const t=await p.tab();await signIn(t,'paula@example.com');console.log(await t.url(),(await t.text()).slice(0,300).replace(/\n+/g,' | '));await t.shot('up-paula');check('Paula signs in with her old password',/store\/paula-bakes/.test(await t.url()));
for(const u of ['content/articles','pages','themes','products','orders','content/files','settings/organization-account','preferences']){await t.go('/store/paula-bakes/'+u);console.log(u,t.status(),(await t.js(`return (document.querySelector('main')||document.body).innerText`)).replace(/\n+/g,' | ').slice(0,170),t.errors().join(';').slice(0,150));await t.shot('up-'+u.replace('/','-'))}
const h=new Http();await h.login('paula@example.com');const r=await h.post('/stores',{name:'Paula Second'});check('Paula, now owner, opens a second store',r.s===201,r.t.slice(0,200));const id=r.d?.id;
for(const u of ['/','/blogs/news','/blogs/news/before-the-upgrade','/pages/about-paula','/cart','/products']){await t.go('http://paula-bakes.localhost:6120'+u);console.log(u,t.status(),(await t.text()).replace(/\n+/g,' | ').slice(0,220));await t.shot('upsite'+u.replace(/\//g,'_'))}
await t.go('http://acme-us.localhost:6120/');await t.shot('upsite-acme');console.log((await t.text()).replace(/\n+/g,' | ').slice(0,250));
const c=await b.person('en');const q=await c.tab();await signIn(q,'dev@acme.test','deservefirst');console.log('dev',await q.url());
}finally{await b.close()}tally()
