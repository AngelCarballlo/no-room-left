// Render supplies the final onrender.com origin at runtime; no URL guess or first redeploy.
import {randomUUID} from 'node:crypto';
import {rename,rm,writeFile} from 'node:fs/promises';

const env=process.env;
const origin=env.RENDER_EXTERNAL_URL??'';
const host=env.RENDER_EXTERNAL_HOSTNAME??'';
const source=env.RENDER_GIT_COMMIT??'';
const validHost=/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.onrender\.com$/;
const inviteLength=env.ARENA_PREVIEW_INVITE?.length??0;
if(env.RENDER!=='true'||!validHost.test(host)||origin!==`https://${host}`||
   (env.PUBLIC_ORIGIN&&env.PUBLIC_ORIGIN!==origin)||!/^[a-f0-9]{40}$/.test(source)||
   !env.DATABASE_URL||inviteLength<24||inviteLength>512||env.ALLOW_GUEST_PLAY){
 console.error('Render preview configuration is incomplete or invalid.');
 process.exit(1);
}
Object.assign(env,{PUBLIC_ORIGIN:origin,NODE_ENV:'production',HOST:'0.0.0.0'});
const version=new URL('../apps/client/dist/version.json',import.meta.url);
const temp=new URL(`version.${randomUUID()}.tmp`,version);
try {
 await writeFile(temp,JSON.stringify({source,protocol:1,build:'render-source'})+'\n',{flag:'wx',mode:0o644});
 await rename(temp,version);
 await import('../apps/server/src/index.ts');
} catch {
 await rm(temp,{force:true}).catch(()=>{});
 console.error('Could not start the protected Render preview. Verify the build and PostgreSQL readiness.');
 process.exit(1);
}
