(() => {
  const { SUPABASE_URL, SUPABASE_ANON_KEY } = window.TELEGRAM_CONFIG || {};
  window.supabaseClient =
    SUPABASE_URL && SUPABASE_ANON_KEY && window.supabase
      ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
      : null;
})();
