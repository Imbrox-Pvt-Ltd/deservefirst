import {chrome,sleep,link,PW} from './lib.mjs';
const lang=process.argv[2]||'en',who=process.argv[3]||'nora',store=process.argv[4]||'Nora Journal';const b=await chrome();try{const p=await b.person(lang);const t=await p.tab();const mail=who+'@example.com';
const say=async n=>{await t.shot(`su-${lang}-${n}`);console.log(`== ${n} ${await t.url()} over=${await t.over()}\n`+(await t.text())+'\n'+(await t.fields()).join('\n')+'\n'+t.errors().join('\n'))};
await t.go('/login');await say('1');await t.fill('input[type=email]',mail);await t.key('Enter');await t.quiet(700);await say('2');
const f=await t.js(`return [...document.querySelectorAll('input')].filter(e=>e.getBoundingClientRect().width).map((e,i)=>{e.setAttribute('data-q',i);return [i,e.type,e.name,e.labels?.[0]?.innerText]})`);console.log(f);
for(const [i,type,,l] of f){if(type==='password')await t.fill(`[data-q="${i}"]`,PW);else if(/last|famille/i.test(l))await t.fill(`[data-q="${i}"]`,'Dubois');else if(/first|prénom/i.test(l))await t.fill(`[data-q="${i}"]`,who[0].toUpperCase()+who.slice(1))}
await t.key('Enter');await sleep(3000);await say('3');
await t.go('/');await say('4');
await t.go('/create-store');await say('5');
await t.fill('input[type=text],input:not([type])',store);await t.quiet();await say('6');
await t.key('Enter');await sleep(4000);await t.quiet();await say('7');
console.log((await link(mail).catch(e=>e.message)));
}finally{await b.close()}
