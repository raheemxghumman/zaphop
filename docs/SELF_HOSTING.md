# Run your own ZapHop

You need a free [Supabase](https://supabase.com) project and somewhere to host static files.

1. Copy `.env.example` to `.env.local` and fill in your project’s values.
2. Create the database, functions and storage:

   ```bash
   npm run db:push
   node scripts/setup-backend.mjs
   npm run fn:deploy
   npm run test:live
   ```

3. Point the apps at your project in `packages/core/src/config.ts` (`DEFAULT_BACKEND`, `SITE`, `REPO`). The extension also names the project in `apps/extension/public/manifest.json`.
4. Build and host the website. `npm run web:deploy` checks the build; `npm run web:deploy -- --yes` puts it on Netlify.

## The owner dashboard

`setup-backend.mjs` writes a one-time owner code to `.secrets/owner-code.txt`. Create an account in ZapHop, open `/owner` and enter it. The code then stops working, and only that account can see the dashboard.

## Signing the Android app

Put a keystore and a file named `android-key.json` in `.secrets/`:

```json
{ "file": "zaphop.jks", "alias": "zaphop", "password": "…" }
```

Keep both safe. Android only installs an update if it is signed with the same key. Without them, builds use the debug key. Put your key’s SHA-256 fingerprint in `apps/web/public/.well-known/assetlinks.json`, so join links open the app.

## Good to know

- Password reset emails need an SMTP server in Supabase’s auth settings.
- The free Supabase plan pauses projects that nobody uses for a week.
