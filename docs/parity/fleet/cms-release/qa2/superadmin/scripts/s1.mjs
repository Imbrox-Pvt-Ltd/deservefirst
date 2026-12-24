import {chrome,Http,check,signIn,PW,sleep,mails} from './lib.mjs';
const L1='68kQJ6SbONzDyRSaBenlBlvMJ0s09P5Kjqln5oXQjtY',L2='1PODAlv95UnEzIPlKBnqKYhDovQ3_DNQaU2XCZOPHGE';
const b=await chrome();try{
const p=await b.person('en');const t=await p.tab();
await t.go('/reset-password?token='+L1);console.log(await t.text(),await t.fields());
for(const f of (await t.js(`return [...document.querySelectorAll('input[type=password]')].map((e,i)=>{e.id||=('p'+i);return '#'+CSS.escape(e.id)})`)))await t.fill(f,PW);
await t.key('Enter');await t.quiet();console.log('OLD LINK:',await t.text());await t.shot('op-oldlink');
await t.go('/reset-password?token='+L2);
for(const f of (await t.js(`return [...document.querySelectorAll('input[type=password]')].map((e,i)=>{e.id||=('p'+i);return '#'+CSS.escape(e.id)})`)))await t.fill(f,PW);
await t.key('Enter');await t.quiet();await sleep(800);console.log('NEW LINK:',await t.url(),await t.text());
await signIn(t,'op@example.com');console.log('AFTER SIGNIN',await t.url(),(await t.text()).slice(0,1500));await t.shot('op-home');
console.log((await p.cookies()).map(c=>[c.name,c.secure,c.httpOnly,c.sameSite,c.path,c.domain].join(' ')));
console.log(t.errors());
}finally{await b.close()}
