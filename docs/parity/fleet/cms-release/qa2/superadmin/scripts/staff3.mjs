// QA2: staff, roles, last owner, one-store manager, over HTTP.
import {Http,check,tally,sleep,PW,link} from './lib.mjs';import {readFileSync} from 'node:fs';const {A,B,N}=JSON.parse(readFileSync('ids.json'));
const n=new Http(),ad=new Http(),be=new Http(),nd=new Http(),op=new Http();await n.login('nora@example.com');await n.store(A.id);await ad.login('adam@example.com');await be.login('bella@example.com');await nd.login('nadia@example.com');await nd.store(N.id);await op.login('op@example.com');
const O='/auth/organization';const ov=async h=>(await h.get(O+'/users')).d;let u=await ov(n);const id=e=>u.people.find(p=>p.email.startsWith(e))?.userId;const role=(re,h=u)=>h.roles.find(r=>re.test(r.name))?.id;
const bad=async(l,p,exp=[403,404,422])=>{const r=await p;check(l,exp.includes(r.s),r.s+' '+(r.e?.detail??JSON.stringify(r.d)))};
const luc=id('luc'),nora=id('nora'),bella=id('bella'),adam=id('adam'),ced=id('cedric');
// adam: one store
const av=await ov(ad);check('one-store manager sees only that store',av.stores.length===1&&!JSON.stringify(av).includes('Nora Second'),JSON.stringify(av.stores)+' roles '+av.roles.map(r=>r.name));
console.log(JSON.stringify(av.people.map(p=>[p.email,p.organizationRoles.map(r=>r.name),p.stores.map(s=>s.name+':'+s.canChange),p.canChange])));
await bad('adam invites into B',ad.post(O+'/invitations',{email:'z1@example.com',roleId:role(/Blog author/),storeIds:[B.id]}));await bad('adam invites into A+B',ad.post(O+'/invitations',{email:'z1@example.com',roleId:role(/Blog author/),storeIds:[A.id,B.id]}));
await bad('adam gives owner',ad.post(O+'/invitations',{email:'z1@example.com',roleId:role(/owner/),storeIds:[],wholeOrganization:true}));await bad('adam makes himself more',ad.post(`${O}/members/${adam}/access`,{roleId:role(/owner/),wholeOrganization:true}));
await bad('adam removes the owner',ad.post(`${O}/members/${nora}/remove`));await bad('adam removes owner from A',ad.post(`${O}/members/${nora}/stores/${A.id}/remove`));await bad('adam removes luc from B',ad.post(`${O}/members/${luc}/stores/${B.id}/remove`));await bad('adam removes luc everywhere',ad.post(`${O}/members/${luc}/remove`));
await bad('adam writes a role',ad.post(O+'/roles',{name:'x',permissions:['store.read']}));await bad('adam edits his own role',ad.post(`${O}/roles/${role(/manager/)}`,{name:'Store manager',permissions:['organization.users.manage']}));
let r=await ad.post(`${O}/members/${luc}/stores/${A.id}/remove`);check('adam can remove luc from A',r.s===200,r.s+' '+r.e?.detail);const lh=new Http();await lh.login(u.people.find(p=>p.userId===luc).email);check('luc keeps B only',(await lh.get('/auth/session')).d.stores.length===1);
// bella
await bad('bella reads users',be.get(O+'/users'));await bad('bella invites',be.post(O+'/invitations',{email:'z@example.com',roleId:role(/Blog author/),storeIds:[A.id]}));await bad('bella ups herself',be.post(`${O}/members/${bella}/access`,{roleId:role(/editor/),storeIds:[A.id]}));
// nadia, other org
for(const [m,p,b] of [['POST',`${O}/members/${bella}/remove`,{}],['POST',`${O}/members/${bella}/access`,{roleId:'ready-made:blog-author',storeIds:[N.id]}],['POST',`${O}/roles/${role(/manager/)}`,{name:'h',permissions:['store.read']}],['POST',`${O}/roles/${role(/manager/)}/delete`,{}]])await bad('nadia '+p.slice(18,40),nd.r(m,p,b));
// last owner
await bad('the only owner cannot remove herself',n.post(`${O}/members/${nora}/remove`));await bad('nor step down',n.post(`${O}/members/${nora}/access`,{roleId:role(/Blog author/),storeIds:[A.id]}));
await bad('role w/o org flag',n.post(`${O}/members/${ced}/access`,{roleId:role(/owner/),storeIds:[A.id]}));
r=await n.post(`${O}/members/${ced}/access`,{roleId:role(/owner/),wholeOrganization:true});check('second owner',r.s===200,r.e?.detail);const c=new Http();await c.login('cedric@example.com');await c.store(A.id);u=await ov(c);
const race=await Promise.all([n.post(`${O}/members/${ced}/remove`),c.post(`${O}/members/${nora}/remove`)]);console.log('owners remove each other at once',race.map(x=>x.s+' '+(x.e?.detail??JSON.stringify(x.d))));
const left=(await Promise.all([n,c].map(async h=>{const s=(await h.get('/auth/session')).d;return s?.roleKeys?.includes('Organization owner')?1:0}))).reduce((a,b)=>a+b);
const {execSync}=await import('node:child_process');console.log(execSync(`mysql -uroot -proot -h127.0.0.1 deservefirst_qa2_superadmin -e "select u.email,r.name,ra.store_id from role_assignments ra join users u on u.id=ra.user_id join roles r on r.id=ra.role_id where r.organization_id='${(await op.get('/platform/stores/'+A.id)).d.organizationId??''}' or r.name like '%owner%'"`)+'');
check('exactly one owner left',left===1,left);
tally();
