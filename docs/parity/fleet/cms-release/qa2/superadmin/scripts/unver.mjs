// QA2: HTTP-only repeats: partner store in the owner's organisation without a browser; blog author reads the organisation; signed-out status.
import {Http} from './lib.mjs';import {readFileSync} from 'node:fs';const {A,B}=JSON.parse(readFileSync('ids.json'));const be=new Http();await be.login('bella@example.com');await be.store(A.id);const o=await be.get('/auth/organization');console.log('F3 Bella reads organization',o.s,JSON.stringify(o.d).slice(0,700));
const an=new Http();for(const p of ['/content/pages','/files/files','/auth/organization'])console.log('signed out',p,(await an.get(p)).s);
// after dismissal from Nora's organisation, does the maker of a dev store keep it?
const n=new Http();await n.login('nora@example.com');await n.store(A.id);const u=(await n.get('/auth/organization/users')).d;const c=u.people.find(p=>/^cedric/.test(p.email));console.log('Nora sees Cedric:',JSON.stringify(c.stores.map(s=>[s.name,s.roles.map(r=>r.name)])));
