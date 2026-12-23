/** node sheet.mjs out.png colWidth maxH file... : side-by-side contact sheet */
import {createRequire} from 'node:module'; const sharp=createRequire(process.env.W+'/node_modules/.pnpm/sharp@0.34.5/node_modules/')('sharp');
const [,,out,cw,mh,...f]=process.argv; const W=+cw,M=+mh; const t=[]; for(const x of f){let b=await sharp(x).resize({width:W}).png().toBuffer(); let m=await sharp(b).metadata(); if(m.height>M){b=await sharp(b).extract({left:0,top:0,width:W,height:M}).png().toBuffer(); m={height:M};} t.push({b,h:m.height});}
const H=Math.max(...t.map(x=>x.h)); await sharp({create:{width:(W+12)*t.length,height:H,channels:3,background:'#f0f'}}).composite(t.map((x,i)=>({input:x.b,left:i*(W+12),top:0}))).png().toFile(out);
