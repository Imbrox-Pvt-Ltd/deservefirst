import {chrome,signIn,sleep,Http,WEB} from './lib.mjs';
const b=await chrome();try{for(let i=0;i<2;i++){const p=await b.person('en');const t=await p.tab();
await t.go('/login');await t.fill('input[type=email]','op2@example.com');await t.key('Enter');await t.quiet(600);const u=await t.url();await t.fill('input[type=password]','Correct-Horse-Battery-77');await t.key('Enter');await sleep(2500);console.log('in at',await t.url());
const c=(await p.cookies()).find(c=>/df_session/.test(c.name));const r=await fetch(u,{redirect:'manual',headers:{cookie:c.name+'='+c.value}});console.log('GET',u,r.status,r.headers.get('location'));
await t.go('/platform');await t.go(u);await sleep(3000);console.log('revisit',await t.url(),(await t.text().catch(()=>'')).slice(0,250).replace(/\n/g,' | '));await t.shot('loop-'+i);
await sleep(6000)}
}finally{await b.close()}
