// QA2 superadmin: a mail server on this machine. Refuses addresses with "bounce" for good, "busy" for now. Appends to mail.jsonl
import net from 'node:net'; import {appendFileSync} from 'node:fs';
const F=new URL('./mail.jsonl',import.meta.url).pathname;
net.createServer(s=>{let b='',data=false,to='';s.write('220 qa ESMTP\r\n');s.on('error',()=>{});
 s.on('data',d=>{b+=d;for(;;){ if(data){const i=b.indexOf('\r\n.\r\n');if(i<0)return;const raw=b.slice(0,i);b=b.slice(i+5);data=false;appendFileSync(F,JSON.stringify({to,at:new Date().toISOString(),raw})+'\n');s.write('250 ok\r\n');continue}
  const i=b.indexOf('\r\n');if(i<0)return;const l=b.slice(0,i);b=b.slice(i+2);const u=l.toUpperCase();
  if(u.startsWith('EHLO')||u.startsWith('HELO'))s.write('250-qa\r\n250 8BITMIME\r\n');
  else if(u.startsWith('RCPT')){to=/<([^>]*)>/.exec(l)?.[1];s.write(/bounce/.test(to)?'550 no such person\r\n':/busy/.test(to)?'451 later\r\n':'250 ok\r\n')}
  else if(u==='DATA'){data=true;s.write('354 go\r\n')} else if(u==='QUIT'){s.end('221 bye\r\n')} else s.write('250 ok\r\n')}})}).listen(Number(process.env.SMTP_PORT||6025),'127.0.0.1');
