import {createRequire} from 'node:module'; const sharp=createRequire(process.env.W+'/node_modules/.pnpm/sharp@0.34.5/node_modules/')('sharp');
const pal=[['#f2c48d','#c9684a','#3b2c35'],['#bcd6d1','#4f8a8b','#1d3c45'],['#e8dcc4','#a3b18a','#344e41'],['#cdb4db','#7b6d8d','#2b2d42'],['#ffe5d9','#e29578','#006d77'],['#d8e2dc','#8d99ae','#2b2d42']];
for(let i=0;i<6;i++){const [a,b,c]=pal[i];const w=i===4?900:1600,h=i===4?1400:1000;
const hills=[0,1,2].map(k=>`<path d="M0 ${h*(.55+k*.13)} C ${w*.25} ${h*(.4+k*.15)}, ${w*.45} ${h*(.7+k*.1)}, ${w*.7} ${h*(.5+k*.14)} S ${w} ${h*(.6+k*.1)}, ${w} ${h*.6} V ${h} H 0 Z" fill="${[b,b,c][k]}" opacity="${.5+k*.25}"/>`).join('');
await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="${a}"/><circle cx="${w*(.2+i*.1)}" cy="${h*.28}" r="${h*.09}" fill="#fff" opacity=".8"/>${hills}</svg>`)).jpeg({quality:82}).toFile(`${process.env.Q}/img/p${i}.jpg`);}
