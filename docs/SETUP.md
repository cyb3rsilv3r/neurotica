# Connecting Neurotica to Supabase, Vercel and GitHub

You'll need: a Supabase account (personal organization), a Vercel account, a GitHub account, Node 18+, and the Supabase CLI (`npm i -g supabase`).

## 1. Supabase project (in your personal org, not Haaraya)

1. supabase.com → create a **personal organization** → **New project** named `neurotica`. Pick the region closest to you (e.g. `us-east-1`).
2. In the repo:
   ```bash
   supabase login
   supabase link --project-ref <your-project-ref>
   supabase db push            # applies supabase/migrations in order
   ```
3. Dashboard → Database → Extensions: enable **pg_cron** and **pg_net**.
4. Dashboard → Vault: add secrets `project_url` = `https://<ref>.supabase.co` and `cron_secret` = a long random string. Then re-run the cron migration:
   ```bash
   supabase db push --include-all   # or paste 20261127001000_cron.sql into the SQL editor
   ```
5. Web Push keys: `npx web-push generate-vapid-keys`. Then:
   ```bash
   supabase secrets set CRON_SECRET=<same as vault> VAPID_PUBLIC_KEY=<pub> VAPID_PRIVATE_KEY=<priv> VAPID_SUBJECT=mailto:you@example.com
   supabase functions deploy generate-occurrences --no-verify-jwt
   supabase functions deploy send-reminders --no-verify-jwt
   ```
   (`--no-verify-jwt` because Cron calls them with `x-cron-secret`, checked in code.)
6. Auth → URL configuration: add your Vercel URL and `http://localhost:5173` to redirect URLs.
7. Run the security advisor (Dashboard → Advisors) and confirm no RLS warnings.

## 2. Local development

```bash
cp .env.example .env.local     # fill in URL + publishable key (Settings → API)
npm install
npm run dev
npm test                       # 35 tests: schema/RPCs on real Postgres, sync, scheduler
```

## 3. GitHub

```bash
git init && git add . && git commit -m "Neurotica Phase 0 foundation"
git remote add origin git@github.com:<you>/neurotica.git && git push -u origin main
```
`.env*` files are git-ignored. Never commit the service-role key.

## 4. Vercel

Import the GitHub repo → framework Vite (auto) → add environment variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` → Deploy. `vercel.json` sets the build and a few security headers.

## First-deploy checklist

- [ ] Sign up in the app (Phone → Account) → a profile, 7 room layouts and all functional furniture appear (Table editor).
- [ ] Create a routine with a reminder policy → within 15 min `occurrences` and `reminders` rows exist.
- [ ] Allow notifications on a phone with the installed PWA → a reminder arrives.
- [ ] Complete it on two devices → one row in `completions`, rewards once.
- [ ] Turn the network off, complete something, turn it back on → it syncs.
