import { PRODUCTION_CONFIG } from './environment.js';
import { SUPABASE_PROXY_PATH } from './apiProxy.js';
// Vite validates and embeds this public configuration at build time.
const configuration = typeof __BRIDGES_CONFIG__ === 'undefined' ? PRODUCTION_CONFIG : __BRIDGES_CONFIG__;
const SUPABASE_URL = configuration.url;
const SUPABASE_API_BASE = configuration.useWorkerProxy ? SUPABASE_PROXY_PATH : SUPABASE_URL;
const SUPABASE_PUBLISHABLE_KEY = configuration.key;
const APP_ENVIRONMENT = configuration.environment;
export { SUPABASE_URL, SUPABASE_API_BASE, SUPABASE_PUBLISHABLE_KEY, APP_ENVIRONMENT };
