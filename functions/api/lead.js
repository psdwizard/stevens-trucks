// Cloudflare Pages Function: POST /api/lead -> DriveCentric (ADF email). Logic lives in lib/relay.js.
import relay from '../../lib/relay.js';
export const onRequest = ({ request, env }) => relay.fetch(request, env);
