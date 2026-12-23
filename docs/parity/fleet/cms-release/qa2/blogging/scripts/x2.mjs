// X-1, X-2, NV-26: ids of store one, asked for by a stranger's store, a blog author and nobody.
import { run, log, WEB, H, API } from './lib.mjs'; import { readFileSync } from 'node:fs'; import { execSync } from 'node:child_process';
const jar=(s)=>JSON.parse(readFileSync(s+'.json')).cookies.find(c=>/df_session/.test(c.name))?.value;
const call=(ses,m,path,b)=>fetch(API+'/2026-01'+path,{method:m,headers:{...(ses?{cookie:'df_session='+ses}:{}),...(b?{'content-type':'application/json'}:{})},body:b&&JSON.stringify(b)}).then(async r=>r.status+' '+(await r.text()).slice(0,70));
const env="bash -c '. ./env.sh >/dev/null; MYSQL_PWD=$(node -p \"decodeURIComponent(new URL(process.env.DATABASE_URL).password)\") mysql -h127.0.0.1 -uroot -N deservefirst_qa2_blogging -e \""; const one=(q)=>execSync(env+q+"\"'").toString().trim().split('\n')[0];
const S='1ed58b59-cfd5-4fd8-a52d-c2c20541e4cf'; const q=(t)=>one(`select id from ${t} where store_id=\\"${S}\\" limit 1`);
const ids={blog_posts:q('blog_posts'),blogs:q('blogs'),menus:q('menus'),comments:q('blog_comments')}; try{ids.messages=q('contact_messages');}catch{} log(JSON.stringify(ids));
const eve=jar('eve'), sam=jar('sam'), maya=jar('j1');
const P={blog_posts:'/content/blog_posts/',blogs:'/content/blogs/',menus:'/content/menus/',comments:'/content/comments/',messages:'/storefront/contact-messages/'};
for (const [k,id] of Object.entries(ids)) if(id){ log('CONTROL maya GET',k,await call(maya,'GET',P[k]+id)); for (const m of ['GET','PATCH','DELETE']) log('  eve',m,k,await call(eve,m,P[k]+id,m==='PATCH'?{title:'pwn',version:1}:undefined)); log('  nobody',await call(null,'GET',P[k]+id)); }
log('eve lists', await call(eve,'GET','/content/blog_posts'));
for (const [m,pa,b] of [['GET','/storefront/contact-messages'],['GET','/storefront/contact-messages/subscribers.csv'],['DELETE','/storefront/contact-messages/'+ids.messages],['GET','/storefront/url-redirects'],['GET','/storefront/editor/themes'],['POST','/content/blog_posts/bulk',{ids:[ids.blog_posts],action:'publish'}],['POST','/content/comments/bulk',{ids:[ids.comments],action:'approve'}],['DELETE','/content/comments/'+ids.comments]]) log('sam',m,pa,await call(sam,m,pa,b));
for (const [k,id] of Object.entries(ids)) log('still there',k,await call(maya,'GET',P[k]+id));
