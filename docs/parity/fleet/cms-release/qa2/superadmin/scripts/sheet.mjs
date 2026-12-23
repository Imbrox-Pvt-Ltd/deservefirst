// contact sheet: node sheet.mjs out cols width f1 f2 ...
import {chrome,D} from './lib.mjs';const [,,out,cols,w,...f]=process.argv;const b=await chrome();const p=await b.person('en',cols*(+w+8),800);const t=await p.tab();
await t.go('file://'+D+'/blank.html');await t.js(`document.body.innerHTML=${JSON.stringify(f.map(x=>`<div style="display:inline-block;vertical-align:top;margin:2px"><div style="font:12px monospace">${x}</div><img src="file://${D}/shots/${x}.jpg" width=${w}></div>`).join(''))};document.body.style='margin:0;background:#888';await Promise.all([...document.images].map(i=>i.decode().catch(()=>0)))`);
await t.shot('../'+out,true);await b.close();
