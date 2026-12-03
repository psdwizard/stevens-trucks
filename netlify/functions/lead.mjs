// Netlify Function: POST /api/lead -> DriveCentric (ADF email). Same logic as the Cloudflare one, in lib/relay.js.
import relay from '../../lib/relay.js';

export default request => relay.fetch(request, {
  ...process.env,
  // The form may only be submitted from this site itself or the live domain
  ALLOWED_ORIGINS: [new URL(request.url).origin, 'https://trucks.stevensauto.com'].join(',')
});

export const config = { path: '/api/lead' };
