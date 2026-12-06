// The two Supabase values that may reach the browser (see .env.example and CLAUDE.md).
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string
  readonly VITE_SUPABASE_ANON_KEY?: string
}

/** package.json's version (Settings › About). */
declare const __APP_VERSION__: string
/** The commit the app was built from, 7 characters (empty outside GitHub Actions). */
declare const __APP_BUILD__: string
