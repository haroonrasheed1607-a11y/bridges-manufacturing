import configuration from '../.netlify/worker-supabase.json';
import { SUPABASE_PROXY_PATH } from '../src/config/apiProxy.js';
import { forwardSupabaseRequest } from './supabaseProxy.js';

export default {
  fetch(request, { ASSETS }) {
    if (new URL(request.url).pathname.startsWith(`${SUPABASE_PROXY_PATH}/`)) {
      return forwardSupabaseRequest(request, configuration);
    }
    return ASSETS.fetch(request);
  },
};
