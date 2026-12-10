// Supabase project shared with the Compliance, NCM and QA Inspection apps; this app uses its own table (fab_plan_state).
// The publishable key is meant to be public: access is controlled by sign-in, row-level security and sign-ups being off.
// Never put a service_role / secret key here.
window.FWP_CFG = {
  url: 'https://kelykmqzfajgzfogtkua.supabase.co',
  anonKey: 'sb_publishable_pkBX2jjs4tNWPzApAYIRBw_WBufmRaN',
};
// Local testing only: http://localhost:<port>/?cloud=http://localhost:54331 points the app at scripts/standin.mjs.
(function () {
  if (!/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) return;
  const q = new URLSearchParams(location.search).get('cloud');
  if (q) sessionStorage.setItem('fwp-cloud', q);
  const s = sessionStorage.getItem('fwp-cloud');
  if (s) window.FWP_CFG = { url: s, anonKey: 'local-test-key' };
})();
