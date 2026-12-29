# PasarKita (Cloudflare Workers)

Tampilan di `public/`, server di `src/`, database SQLite di Durable Object.
Versi lama (server di Mac) tersimpan di branch `versi-mac`.

    npm install
    npm run dev      # uji lokal
    npm run deploy   # deploy

Workers Builds: build command `npm run build`, deploy command `npx wrangler deploy`.
Di Worker yang melayani URL publik, buka Settings → Variables and Secrets (runtime). Tambahkan GMAIL_USER dan GMAIL_APP_PASSWORD sebagai Secret, lalu Deploy. Gunakan sandi aplikasi Google 16 karakter. Jangan simpan di Git. Opsional GOOGLE_CLIENT_ID.
