import { run, shot, body, log, A, ctx, save, get, site, H, WEB } from './lib.mjs';
await run(async(p)=>{ const h=async(l)=>{ await new Promise(r=>setTimeout(r,1500)); const b=(await get(site(H,'/'))).body; log(l,'posts on home',(b.match(/post-row__excerpt|post-row__title|class="post-row/g)||[]).length); };
 const q=await p.context().browser().newPage(); await q.goto(site(H,'/')); await shot(q,'o2-home-after'); 
 const ren=async(to)=>{ await p.goto(A+'/content/blogs'); await p.getByRole('link',{name:/News/}).first().click(); await p.waitForTimeout(800); await p.getByRole('button',{name:/^(Edit|Modifier)$/}).click(); await p.getByLabel(/^(URL handle|Identifiant d.URL)$/).first().fill(to); await save(p); };
 await h('journal'); await ren('news'); await h('news'); await ren('journal2'); await h('journal2'); 
 await p.goto(A+'/themes'); await p.getByText(/Edit theme|Modifier le thème/).first().click(); await p.waitForTimeout(3000); await p.getByText(/Featured blog posts|Articles de blog en vedette|Articles.*une/).first().click().catch(e=>log('x')); await p.waitForTimeout(1200); await shot(p,'o2-ed');
 await ren('news'); await h('news'); 
},{...ctx,save:undefined});
