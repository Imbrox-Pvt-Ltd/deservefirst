import {chrome,as,Http,sleep,WEB} from './lib.mjs';import {readFileSync} from 'node:fs';const {A,B}=JSON.parse(readFileSync('ids.json'));
const b=await chrome();const main=async t=>(await t.js(`return (document.querySelector('[role=dialog]')?'DIALOG: '+document.querySelector('[role=dialog]').innerText+'\\n----\\n':'')+(document.querySelector('main')||document.body).innerText`)).replace(/\n+/g,'\n');
const show=async(t,l,n=700)=>{await t.shot('ui-'+l);console.log(`\n== ${l} ${(await t.url()).replace(WEB,'')}\n`+(await main(t)).slice(0,n));const e=t.errors();if(e.length)console.log('ERR',e)};
try{const {t,http}=await as(b,'op@example.com');
await http.patch('/auth/me',{locale:'en-US'});await t.go('/platform/modules/discounts');await t.click(/^Selected stores/,'label');await show(t,'sel1',900);console.log((await t.fields()).join('\n'));
await t.click(/save|continue|add stores/i).catch(e=>console.log(e.message));await show(t,'sel2',900);console.log((await t.fields()).slice(-14).join('\n'));
}finally{await b.close()}
