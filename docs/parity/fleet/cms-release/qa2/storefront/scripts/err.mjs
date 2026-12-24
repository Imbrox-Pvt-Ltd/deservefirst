import {pub} from './lib.mjs'; import {writeFileSync} from 'node:fs';
const show=(n,r)=>{writeFileSync(`${process.env.Q}/err-${n}.html`,r.buf);console.log(n,r.status,r.headers['content-type'],r.headers['cache-control'],r.headers['retry-after'],r.headers['content-language'],JSON.stringify((r.text.match(/<title>[^<]*|<h1[^>]*>[^<]*|<html[^>]*>/g)??[r.text.slice(0,200)])));};
const f={'content-type':'application/x-www-form-urlencoded'}; const P='/blogs/news/forty-one-frozen-mornings/comments';
const enc=o=>new URLSearchParams(o).toString(); const c=(o)=>enc({form_type:'new_comment',utf8:'✓','comment[author]':o.a??'Ann','comment[email]':o.e??'ann@visitor.example','comment[body]':o.b??'Hello'});
const post=(h,p,b,x={})=>pub(h,p,{method:'POST',headers:{...f,'content-length':Buffer.byteLength(b),...x},body:b});
const only=process.argv[2];
if(only==='a'){
for(const h of ['harbour','acme-us']){
show(h+'-414',await pub(h,'/search?q='+'a'.repeat(9000)).catch(e=>({status:e.code,headers:{},text:'',buf:''})));
show(h+'-414b',await pub(h,'/'+'a'.repeat(3000)));
show(h+'-414c',await pub(h,'/search?q='+'a'.repeat(20000)).catch(e=>({status:e.code,headers:{},text:'',buf:''})));
show(h+'-413',await post(h,P,c({b:'x'.repeat(3e6)})).catch(e=>({status:e.code,headers:{},text:'',buf:''})));
show(h+'-fr413',await post(h,'/fr-fr'+P,c({b:'x'.repeat(3e6)}),{'accept-language':'fr'}).catch(e=>({status:e.code,headers:{},text:'',buf:''})));
show(h+'-badenc',await pub(h,'/%E0%A4%A')); show(h+'-put',await pub(h,'/',{method:'PUT'})); show(h+'-json',await post(h,P,'{}',{'content-type':'application/json'}));
show(h+'-empty',await post(h,P,c({a:'',e:'bad',b:''}))); show(h+'-toolong',await post(h,P,c({b:'x'.repeat(20000)})));
} show('nohost',await pub('nobody.localhost:6122','/')); show('priv',await pub('nobody.localhost:6122','/robots.txt'));}
if(only==='b'){let n=0,last;for(const h of ['harbour','acme-us']){for(let i=0;i<40;i++){last=await post(h,P,c({b:'Comment number '+i}));if(last.status===429)break;n++}console.log(h,'accepted',n,last.headers.location);n=0;show(h+'-429',last);show(h+'-fr429',await post(h,'/fr-fr'+P,c({b:'fr'})));}}
