# TaskPet v3 — Edizione 2 Persone (PWA)

Web app / Progressive Web App gratuita installabile su **iOS, Android e Windows**, basata su React, Vite, Tailwind CSS, Supabase e GitHub Pages.

## Struttura del progetto

- `.github/workflows/deploy.yml` — Deploy automatico su GitHub Pages (Node.js 24)
- `public/` — Manifest PWA, Service Worker (`sw.js`), icona SVG e icone PNG
- `supabase/schema.sql` — Tabelle, RLS, trigger, RPC atomica, Storage bucket e Realtime
- `supabase/functions/send-push/index.ts` — Edge Function Deno per notifiche Web Push
- `src/` — Frontend React + componenti pixel art (`PixelArt.jsx`)

## Guida rapida di attivazione

### 1. Supabase (Gratis)
1. Crea un nuovo progetto su supabase.com.
2. Apri **SQL Editor → New query**, incolla tutto `supabase/schema.sql` e clicca **Run**.
3. Vai in **Authentication → Sign In / Providers → Email** e disattiva **Confirm email**.
4. In **Project Settings → API** copia `Project URL` e la chiave `anon` / `publishable`.

### 2. GitHub Pages (Gratis)
1. Carica tutti i file di questa cartella in un repository pubblico su GitHub (mantieni cartelle e file nascosti come `.github/workflows/deploy.yml`, `.gitignore`, `.env.example`).
2. Vai in **Settings → Secrets and variables → Actions → New repository secret** e aggiungi:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
3. Vai in **Settings → Pages → Source** e seleziona **GitHub Actions**.
4. Apri **Actions** e attendi che il workflow diventi verde.

### 3. Notifiche Push ad app chiusa (Opzionale)
1. Genera le chiavi VAPID con Deno:
   `deno run https://raw.githubusercontent.com/negrel/webpush/master/cmd/generate-vapid-keys.ts`
2. Aggiungi `VITE_VAPID_PUBLIC_KEY` nei Secrets di GitHub Actions e rilancia il workflow.
3. Aggiungi in **Supabase → Edge Functions → Secrets**: `VAPID_KEYS_JSON`, `VAPID_CONTACT_EMAIL`, `WEBHOOK_SECRET`.
4. Pubblica `supabase/functions/send-push/index.ts` come Edge Function `send-push` disattivando **Verify JWT**.
5. Crea i 3 Database Webhooks su Supabase (header `x-webhook-secret` = tuo `WEBHOOK_SECRET`):
   - `nudges` (`INSERT`)
   - `shared_tasks` (`INSERT`)
   - `task_verifications` (`INSERT` e `UPDATE`)

### 4. Installazione su dispositivi
- **iPhone / iPad:** Safari → Condividi → Aggiungi alla schermata Home (apri dall'icona e attiva le notifiche).
- **Android:** Chrome → menu ⋮ → Installa app.
- **Windows:** Edge o Chrome → icona Installa nella barra indirizzi.
