// Cron-only endpoints check a shared secret (stored in Vault for pg_cron
// and as the CRON_SECRET function secret). The service-role key is read
// from the Edge Function environment and never leaves the server.
import { createClient } from 'npm:@supabase/supabase-js@2';

export function assertCron(req: Request) {
  const want = Deno.env.get('CRON_SECRET');
  if (!want || req.headers.get('x-cron-secret') !== want) throw new Response('forbidden', { status: 403 });
}

export function adminClient() {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
}

export function handle(fn: (req: Request) => Promise<Response>) {
  return async (req: Request) => {
    try { return await fn(req); }
    catch (e) { if (e instanceof Response) return e; console.error(e); return new Response(JSON.stringify({ error: String(e) }), { status: 500 }); }
  };
}
