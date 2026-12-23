import {chrome,as,Http,sleep,WEB,check,tally,PW,mails,link} from './lib.mjs';import {readFileSync} from 'node:fs';const {A,B,N}=JSON.parse(readFileSync('ids.json'));
const b=await chrome();const dlg=t=>t.js(`return document.querySelector('dialog[open],[role=dialog]')?.innerText??''`);const main=async t=>(await t.js(`return (document.querySelector('main')||document.body).innerText`)).replace(/\n+/g,'\n');
const S='/store/'+A.handle;
try{const {t,http}=await as(b,'nora@example.com',{store:A.id});
await t.go(S+'/settings');const hrefs=await t.js(`return [...document.querySelectorAll('a')].map(a=>a.innerText.trim().replace(/\\n/g,' ')+' -> '+a.getAttribute('href'))`);console.log(hrefs.join('\n'));
const u=hrefs.find(h=>/^Users/.test(h)).split(' -> ')[1];await t.go(u);console.log(await t.url(),await main(t));console.log((await t.fields()).join('\n'));await t.shot('staff1',true);
await t.click(/invite|add (user|staff|people)/i);console.log('INVITE',await t.url(),await dlg(t)||'',(await main(t)).slice(-1500));console.log((await t.fields()).slice(-25).join('\n'));await t.shot('staff2');
}finally{await b.close()}
