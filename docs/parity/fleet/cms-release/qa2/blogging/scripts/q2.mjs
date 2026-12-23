// API checks as the owner, theme editor with the email banner (eve is unconfirmed).
import { run, shot, log, WEB, H, API, A, get, site } from './lib.mjs'; import { readFileSync } from 'node:fs';
const jar=(s)=>JSON.parse(readFileSync(s+'.json')).cookies.find(c=>/df_session/.test(c.name))?.value; const maya=jar('j1');
const S='1ed58b59-cfd5-4fd8-a52d-c2c20541e4cf';
const call=(m,path,b)=>fetch(API+'/2026-01'+path,{method:m,headers:{cookie:'df_session='+maya,...(b?{'content-type':'application/json'}:{})},body:b&&JSON.stringify(b)}).then(async r=>{const t=await r.text();let j;try{j=JSON.parse(t)}catch{};return {s:r.status,j,t:t.slice(0,260)}});
const step=async(n,f)=>{try{await f()}catch(e){log('STEP FAIL',n,String(e.message).split('\n').slice(0,2).join(' '))}};
const blog='d52c8e62-2b1a-40a8-8000-d3ea151ba6ab';
await step('redirects',async()=>{ const mk=(path,target)=>call('POST','/storefront/url-redirects',{from:path,to:target}); let r=await mk('/old-about','/blogs/news'); log('redir create',r.s,r.t.slice(0,160)); r=await mk('/blogs/recipes-notes','/search'); log('live source',r.s); await mk('/old-two','/blogs/recipes-notes'); r=await mk('/blogs/news','/search'); log('live source',r.s,r.t.slice(0,160)); let n=0; for(let i=0;i<55;i++) if((await mk('/bulk-'+i,'/')).s<300) n++; log('bulk made',n); for (const u of ['/old-about','/blogs/news','/old-two','/blogs/recipes-notes']) { const x=await fetch(site(H,u),{redirect:'manual'}); log(u,x.status,x.headers.get('location')); } });
await run(async(p)=>{ await p.goto(A+'/redirects'); await p.waitForTimeout(800); const c=()=>p.locator('main tbody tr').count(); const a=await c(); const nx=p.locator('main button, main a').filter({hasText:'›'}).last(); await nx.click({timeout:4000}).catch(e=>log('no next')); await p.waitForTimeout(1200); log('redirect rows p1',a,'p2',await c()); await shot(p,'q1-red'); },{state:'j1'});

const rows=(await call('GET','/storefront/url-redirects?limit=100')).j.data.filter(r=>/^\/bulk-/.test(r.path||r.from)); log('bulk delete',(await call('POST','/storefront/url-redirects/bulk-delete',{ids:rows.map(r=>r.id)})).t.slice(0,120), rows.length);
