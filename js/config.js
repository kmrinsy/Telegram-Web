/**
 * Telegram Web — runtime configuration.
 *
 * Only PUBLIC values belong here. The publishable (anon) key is designed to
 * be shipped to browsers; Row Level Security is the real security boundary.
 * NEVER put a secret / service_role key in this file.
 *
 * Leave SUPABASE_URL / SUPABASE_ANON_KEY empty to run in localStorage demo mode.
 */
window.TELEGRAM_CONFIG = {
  SUPABASE_URL: 'https://ludwlubpsjjsfsfsjjmh.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_qmAKCwcWe8Z4H_d2R-Na5g_wr0aqgDO',
  MEDIA_BUCKET: 'media'
};
