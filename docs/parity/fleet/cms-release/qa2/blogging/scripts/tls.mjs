// QA only: HTTPS in front of the admin, because WebKit keeps Secure cookies off http://localhost.
import https from 'node:https'; import http from 'node:http'; import fs from 'node:fs';
https.createServer({key:fs.readFileSync('tls.key'),cert:fs.readFileSync('tls.crt')},(q,s)=>{ const u=http.request({host:'localhost',port:6221,method:q.method,path:q.url,headers:{...q.headers,host:'localhost:6443','x-forwarded-proto':'https'}},r=>{s.writeHead(r.statusCode,r.headers);r.pipe(s);}); u.on('error',()=>s.writeHead(502).end()); q.pipe(u);}).listen(6443,'127.0.0.1');
