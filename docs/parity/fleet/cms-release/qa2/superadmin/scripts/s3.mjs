import {chrome,signIn,sleep,link,Http,PW} from './lib.mjs';
const b=await chrome();try{for(const lang of ['en','fr']){const p=await b.person(lang);const t=await p.tab();
const since=new Date().toISOString();const h=new Http();console.log((await h.post('/auth/forgot-password',{email:'op@example.com'})).s);const l=await link('op@example.com',undefined,since);
await t.go(l);await t.fill('input[type=password]',PW);await t.key('Enter');await t.quiet();await sleep(800);console.log((await t.text()).slice(0,80));
const m=t.ev.length;await t.go('/login');await t.fill('input[type=email]','op@example.com');await t.key('Enter');await t.quiet(600);await t.fill('input[type=password]',PW);await t.key('Enter');await sleep(4000);
console.log('->',await t.url(),(await t.text()).slice(0,200).replace(/\n/g,' | '));
console.log(t.ev.slice(m).filter(e=>e.method==='Network.requestWillBeSent'&&!/_next|\.js|\.css|font/.test(e.params.request.url)).map(e=>e.params.request.method+' '+e.params.request.url.slice(21,110)).join('\n'));
const r=await h.login('op@example.com');console.log(r.s,JSON.stringify(r.d));}
}finally{await b.close()}
