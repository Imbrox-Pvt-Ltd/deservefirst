// Real accounts, stores and posts made with the OLD release (23a542d), before the upgrade.
import {Http,PW} from './lib.mjs';
for(const [e,f,l,n] of [['paula@example.com','Paula','Parker','Paula Bakes'],['quentin@example.com','Quentin','Quirke','Quentin Blog']]){const h=new Http();let r=await h.login(e);
r=await h.post('/stores',{name:n,handle:n.toLowerCase().replace(' ','-')});console.log('store',r.s,r.t.slice(0,250));const id=r.d?.id??r.d?.store?.id??r.d?.storeId;console.log('switch',(await h.store(id)).s);
r=await h.post('/content/blog_posts',{title:'Before the upgrade',body:'<p>Old text of '+f+'</p>'});console.log('post',r.s,r.t.slice(0,200));if(r.d?.id){r=await h.patch('/content/blog_posts/'+r.d.id,{version:r.d.version??1,status:'published'});console.log('publish',r.s,r.t.slice(0,200))}
r=await h.post('/content/pages',{title:'About '+f,body:'<p>About</p>'});console.log('page',r.s,r.t.slice(0,120));}
