/** Browser helper: engines matching the installed builds. */
import {createRequire} from 'node:module';
const pw=createRequire(process.env.PLAYWRIGHT_MODULES)('playwright-core');
export const engines={chromium:pw.chromium,firefox:pw.firefox,webkit:pw.webkit};
export async function open(engine='chromium',opts={}){const b=await engines[engine].launch({headless:true}); const c=await b.newContext({viewport:{width:1280,height:900},...opts}); return {b,c,close:async()=>{await c.close();await b.close();}};}
