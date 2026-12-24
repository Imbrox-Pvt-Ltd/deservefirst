import {chrome,signIn,sleep} from './lib.mjs';
const b=await chrome();try{const p=await b.person('en');const t=await p.tab();
for(let i=0;i<3;i++){await t.go('/login');const m=t.mark;await t.fill('input[type=email]','op@example.com');await t.key('Enter');await t.quiet(600);const u1=await t.url();await t.fill('input[type=password]','Correct-Horse-Battery-77');await t.key('Enter');await sleep(2500);
console.log(i,u1,'->',await t.url(),(await t.text()).slice(0,200).replace(/\n/g,' | '));
console.log(t.ev.slice(m).filter(e=>e.method==='Network.requestWillBeSent'&&!/_next|\.js|\.css|font/.test(e.params.request.url)).map(e=>e.params.request.method+' '+e.params.request.url.slice(21,110)).join('\n'));
console.log(t.ev.slice(m).filter(e=>e.method==='Network.responseReceived'&&e.params.response.status>=400).map(e=>e.params.response.status+' '+e.params.response.url));
await p.setCookies([{name:'__Host-df_session',value:'',url:'http://localhost:6220',path:'/',secure:true}]);await sleep(3000)}
}finally{await b.close()}
