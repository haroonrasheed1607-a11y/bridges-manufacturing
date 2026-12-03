import {readFile,access,mkdir,writeFile} from 'node:fs/promises';
import {spawnSync} from 'node:child_process';
import {loadEnv} from 'vite';
import {resolveEnvironment} from '../src/config/environment.js';

const environment = process.argv[2] || 'production';
const env = {...loadEnv('production', process.cwd(), 'VITE_'), ...process.env};
const configuration = resolveEnvironment({...env, VITE_APP_ENV: env.VITE_APP_ENV || environment});
if (configuration.environment !== environment) throw new Error(`This Worker requires the ${environment} configuration.`);

const commit=process.env.WORKERS_CI_COMMIT_SHA||process.env.CF_PAGES_COMMIT_SHA||process.env.COMMIT_REF;
let built=false;
try{const release=JSON.parse(await readFile('.netlify/build-version.json','utf8'));await access('dist/index.html');await access('dist/version.json');built=process.env.WORKERS_CI==='1'&&!!commit&&release.commit===commit;}catch{}
if(!built){
  const result=spawnSync('npm',['run','build'],{
    env: {...env, VITE_APP_ENV: environment, BRIDGES_WORKER_BUILD: '1'},
    stdio:'inherit',shell:process.platform==='win32',
  });
  if(result.status!==0)process.exit(result.status||1);
}

await mkdir('.netlify', {recursive:true});
await writeFile('.netlify/worker-supabase.json', JSON.stringify(configuration) + '\n');
