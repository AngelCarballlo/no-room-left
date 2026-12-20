import {globSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
const files=globSync(['apps','packages','scripts'].map(root=>`${root}/**/*.{test,spec}.{ts,mjs,js}`),{exclude:['**/node_modules/**','**/dist/**']}).sort();
if(!files.length) throw Error('No tests found');
process.exitCode=spawnSync(process.execPath,['--test',...files],{stdio:'inherit'}).status??1;
