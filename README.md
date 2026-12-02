# Telegram Web

A responsive, Telegram-style messenger built with **plain HTML, CSS and JavaScript**. No framework, no build step.

Dark-first interface, blue accent, chat list + conversation, fast and simple on laptop and phone.

## Stack

| Layer | Service |
| --- | --- |
| Hosting | Vercel, deployed from this repository through the Vercel Git integration |
| Database, auth, realtime | Supabase (`supabase/schema.sql`) |
| Images and media | Supabase Storage bucket `media` (never committed to Git) |

## Deploying

Every push to `main` deploys production on Vercel automatically; pull requests get preview deployments.
Do not deploy with the Vercel CLI or drag and drop. Push to GitHub instead.

## Modes

- **Supabase mode** (default once `js/config.js` has a URL and public key): email magic-link sign-in, chats, messages, read receipts, realtime, uploads to Storage.
- **Demo mode** (leave `js/config.js` values empty): everything runs on `localStorage` with demo chats.

Only the public (publishable / anon) key belongs in `js/config.js`. Never commit a secret or `service_role` key.

## Using it

1. Open the site and sign in with your email (magic link).
2. Menu (top left): **New group**, **New chat** (by username or name), **Sign out**.
3. In a group, the three-dot button adds a member by username or name (owner/admin only).
4. The paperclip uploads an image, video, audio, PDF or text file to the `media` bucket.

## Structure

```
index.html
css/styles.css
js/app.js          # UI logic: demo mode + Supabase mode
js/config.js       # public Supabase URL + publishable key
js/supabase.js     # creates window.supabaseClient
supabase/schema.sql # tables, RLS, realtime, storage
vercel.json        # static hosting + security headers
.env.example
```

## Supabase setup checklist

- Run `supabase/schema.sql` in the SQL Editor.
- Authentication, URL Configuration: Site URL is the Vercel production URL; Redirect URLs include `http://localhost:3000/**` and the Vercel URL with `/**`.
- Authentication, Providers: Email enabled.
