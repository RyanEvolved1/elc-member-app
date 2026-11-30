// Supabase project for the live app. Both values are safe to publish:
// the public (anon) key only allows what the database rules in supabase/schema.sql allow.
// Find them in Supabase: Project Settings -> API (or the "Connect" button).
window.ELC_CONFIG = {
  supabaseUrl: '',      // e.g. 'https://abcdefghijkl.supabase.co'
  supabaseAnonKey: '',  // the "anon public" / publishable key, NOT the service_role / secret key
};
