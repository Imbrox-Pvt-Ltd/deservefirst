import { run, shot, body, log, A, ctx, ed, html, save, get, site, H, WEB } from './lib.mjs';
const engine=process.argv[2]||'chromium';
await run(async(p)=>{ const T=(n)=>p.locator(`[data-tool="${n}"]`); 
 for(const [k,b] of [['b','bold'],['i','italic'],['u','underline']]) for (const how of ['key','btn']) { await p.goto(A+'/content/articles/new'); await p.waitForTimeout(500); await ed(p).click(); await p.keyboard.type('plain'); if(how=='key') await p.keyboard.press((engine=='firefox'?'Meta':'Meta')+'+'+k); else await T(b).click(); await p.keyboard.type(' word'); if(how=='key') await p.keyboard.press('Meta+'+k); else await T(b).click(); await p.keyboard.type(' end'); log(engine,b,how,JSON.stringify(await html(p))); }
 if(engine!=='chromium') return;
 // B3
 await p.goto(A+'/content/articles/new'); await p.waitForTimeout(500); await p.locator('main input').first().fill('Ampersand post'); await ed(p).click(); await p.keyboard.type('Tom  & Jerry <3 "x"  end'); await p.getByRole('radio',{name:/^Visible/}).check(); await save(p); await p.waitForTimeout(800); log(await html(p)); for(const u of ['/','/blogs/journal','/blogs/journal.atom','/search?q=Ampersand']){ const h=(await get(site(H,u))).body; const i=h.indexOf('Jerry'); log(u,JSON.stringify(h.slice(i-60,i+40))); }
 log('meta',(await get(site(H,'/blogs/journal/ampersand-post'))).body.match(/<meta name="description"[^>]*>/)?.[0]);
 // S21 tag
 await p.locator('main').getByLabel(/^(Tags|Mots-clés)$/).fill('日本'); await p.keyboard.press('Enter'); await save(p); const h=(await get(site(H,'/blogs/journal/ampersand-post'))).body.match(/tagged\/[^"]*/)?.[0]; log('tag',h,(await get(site(H,'/blogs/journal/'+h))).status);
},{...ctx,save:undefined,engine});
