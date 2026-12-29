# PasarKita (Cloudflare Workers)

Tampilan di `public/`, server di `src/`, database SQLite di Durable Object.
Versi lama (server di Mac) tersimpan di branch `versi-mac`.

    npm install
    npm run dev      # uji lokal
    npm run deploy   # deploy

Workers Builds: build command `npm run build`, deploy command `npx wrangler deploy`.
Secret di Worker: GMAIL_USER + GMAIL_APP_PASSWORD, atau RESEND_API_KEY + EMAIL_FROM. Opsional: GOOGLE_CLIENT_ID.
