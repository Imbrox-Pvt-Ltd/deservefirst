import {login,call} from './lib.mjs'; const h=process.argv[2]; const s=await login('dev@acme.test',undefined,'st-'+h);
const must=async(...a)=>{const r=await call(s,...a); if(r.status>=300) throw new Error(a.slice(0,2).join(' ')+' '+r.status+' '+JSON.stringify(r.body).slice(0,500)); return r.body.data};
const st=(await must('GET','/auth/session')).stores.find(x=>x.handle===h); await must('POST','/auth/switch-store',{storeId:st.id});
await must('PUT','/storefront/access',{state:'open',expectedVersion:(await must('GET','/storefront/access')).version});
if(process.argv[3]==='empty'){console.log('opened');process.exit()}
const p=(await must('GET','/auth/store-profile')); console.log(p.choices.locales);
const long='Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft';
let news=(await must('GET','/content/blogs')).find(b=>b.handle==='news')??await must('POST','/content/blogs',{title:'News',handle:'news'});
await must('PATCH','/content/blogs/'+news.id,{version:news.version,commentPolicy:'open'});
const mk=(t,b,x={})=>must('POST','/content/blog_posts',{blogId:news.id,title:t,body:b,status:'published',authorUserId:'seed-user',...x});
await mk(long+' '+long,`<p>${long}${long}</p><p>https://example.com/${'averylongpathsegment'.repeat(12)}</p><pre><code>${'x = 1; '.repeat(60)}</code></pre><table><tr>${Array.from({length:14},(_,i)=>`<th>Column ${i}</th>`).join('')}</tr><tr>${'<td>1234567890</td>'.repeat(14)}</tr></table>`,{handle:'long-word',tags:['T'.repeat(200),long]});
await mk('W'.repeat(255),'<p>x</p>',{handle:'w255'});
await mk('A perfectly ordinary title that simply keeps going because the writer could not decide where it should stop and nobody told them to, which is how these things usually happen in the end','<p>ok</p>',{handle:'long-title'});
await mk('رحلة إلى الميناء القديم في الشتاء','<h2>ماذا وجدنا</h2><p>غادرت العبّارة عند السادسة وعشر دقائق، مما يعني المغادرة في الظلام في أكتوبر (2026).</p><ul><li>أحضر معطفاً</li><li>اطلب الخبز البني</li></ul><blockquote><p>لا أحد يذهب إلى الميناء من أجل الطقس.</p></blockquote>',{handle:'arabic',tags:['شتاء','ميناء']});
await mk('חורף בנמל','<p>המעבורת יצאה בשש ועשרה, כלומר בחושך.</p>',{handle:'hebrew',tags:['חורף']});
const pg=await must('POST','/content/pages',{title:long,body:'<p>من نحن</p>'}); await must('POST',`/content/pages/${pg.id}/status`,{version:pg.version,status:'published'}); console.log(pg.handle);
