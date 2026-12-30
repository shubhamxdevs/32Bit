# 32 Bit

32 Bit serves the React gallery, API and Studio from one Node service. Five built-in sets include 20 downloads. Each set pairs desktop, laptop and mobile wallpapers with a matching square profile picture. Older three-image uploads stay available. Choose Add DP in Studio to complete one. The circle preview only shows how social apps may crop the square original.

## Try it on Windows

Use an up-to-date Node.js 22 (22.13 or newer) or Node 24 and npm. Extract the ZIP, open the folder containing package.json in VS Code, then run these commands in Git Bash or PowerShell.

```sh
npm ci
npm run dev
```

Visit http://localhost:5173 after the terminal prints the address. Leave the terminal running. Press Ctrl+C to stop. To change the port run `npm run dev -- --port 5180`. This command builds the frontend and runs a local server. Restart it after editing source files.

With no .env the app uses embedded PostgreSQL via PGlite and local files in .local. You do not need to create any accounts at a cloud provider for this mode. The console prints the demo admin address and a randomly generated password on each start. Sign in with those details, then open **Studio**. The password changes each restart. Gallery data persists locally. Run only one dev process per folder. The first start may take a moment to initialize.

Local data remains separate from Neon and R2. Switching to the cloud does not migrate demo uploads, likes or accounts. The five bundled sets appear once on the first startup of each database. Editing and deleting sample entries does not modify the original assets in the repository. Do not put confidential files in public.

## Connect your own Neon and private R2

1. Stop the demo. Copy .env.example to .env in the project root. Git Bash users can run `cp .env.example .env`. In PowerShell use `Copy-Item .env.example .env`.
2. Set DATABASE_URL to the pooled Neon PostgreSQL connection string for a dedicated project. Keep its parameters. Use a role able to create the wall24 schema and its own tables. The server sets TLS certificate verification for remote Postgres and creates its tables automatically. Do not paste the URL into the client.
3. Use one empty private R2 Standard bucket. Leave public development access and custom domains disabled. Give the server its own R2 S3 credentials with Object Read & Write scoped to that bucket only. Set R2_ACCOUNT_ID, R2_BUCKET_NAME, R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY. R2_REGION is auto. Use the S3 API base URL in R2_ENDPOINT, with no bucket name or path. For a default bucket the endpoint can also be left blank when R2_ACCOUNT_ID is present.
4. Set ADMIN_EMAIL to an address only you use. In a normal interactive terminal run `npm run admin:hash`. Enter a unique password of 14–128 characters. Paste the entire ADMIN_PASSWORD_HASH line into .env. If Git Bash reports no interactive terminal, use PowerShell. Sign in on the normal Sign in screen with that email and the original password. The admin is reserved during setup. A regular signup cannot become admin. Replacing the hash and restarting invalidates old admin sessions.
5. Set BILLING_DAY to the UTC day of the month when you want the app to reset request counters. See cost limits below. No VITE_ variables are required. Never commit .env, .local or credentials. Do not put secrets in a Vercel frontend, GitHub repository or screenshots.
6. Optional live credentials test: `npm run check:cloud` executes SELECT 1 and writes, reads and removes one tiny text object with a unique healthchecks/ key. It uses real operations outside Studio counters. This command does not create or drop database tables.
7. Start `npm run dev` again. It now uses your real database and bucket. Sign in, open Studio and confirm you see R2 usage estimates. Production requires full cloud settings and will refuse to start with missing values.

## Admin workflow

- Click **Studio → Upload set**. Select one desktop, one laptop, one mobile and one square DP image. Choose four distinct, still JPEG, PNG or WebP files, each up to 30 MB and 48 megapixels. Original file bytes, including metadata, are available for download. Remove any private EXIF data before uploading.
- Desktop requires 1600 × 900 or larger with an aspect ratio of 1.70–3.65. Laptop requires 1440 × 900 or larger with a ratio of 1.30–1.81. Mobile requires 800 × 1600 or larger with a ratio of 0.38–0.57. DPs must be square and at least 1024 × 1024. Keep the subject centered for round profile icons.
- For a quick test choose gear-desktop.jpg, gear-laptop.jpg, gear-mobile.jpg and gear-dp.png from server/samples. Type a title, category, mood, color, subject position and optional searchable tags. The first three metadata fields after title accept new values. Filters update from the catalog. Publish once. Open the result, switch devices and compare a download with the original. Delete the test entry when finished.
- An upload creates four originals and four WebP previews under desktop/, laptop/, mobile/, dp/ and thumbnails/. The API validates all files before sending anything. It stages uploads and publishes one complete database record. Failed operations trigger cleanup. Incomplete staging records older than an hour are swept at startup and hourly. Pending deletes can be retried in Studio.
- Click the star to feature a set. Pencil edits metadata. The trash button asks for confirmation and deletes the entire entry, related likes and history. To replace artwork, publish a complete new set first, then remove the old set. Keep your own backup of originals.
- Anyone can download a file or ZIP. Accounts save sets with the heart. The folder icon assigns a saved set to one named collection. History shows the latest access per set and download type, up to 200 entries. A count records a prepared download, not a confirmed file save on the user's device.

## Deploy as one web service

Use one Node web service and one repository. No separate frontend deployment or API URL is needed. Do not connect the project as a static-only site.

| Setting | Value |
| --- | --- |
| Runtime | Node 24 |
| Build command | npm ci --include=dev && npm run build |
| Start command | npm start |
| Health check | /healthz |
| APP_ORIGIN | Your exact public HTTPS origin, e.g. https://your-service.onrender.com |
| PORT | Provided by your web host |
| Secrets | Same database, R2, admin and quota settings as local cloud mode |

Configure APP_ORIGIN before startup. Use no path or trailing query. If you switch domains, update it and redeploy. Redirect alternate hostnames to the canonical origin. Set TRUST_PROXY_HOPS to the verified number of trusted proxies in front of Express, usually 1 for a single reverse proxy. Direct exposure should use 0. Configure your host to allow multipart requests up to about 91 MB, sufficient memory and temporary disk. The backend serves image traffic, so check host bandwidth and upload limits separately.

Use one application instance initially. Session storage and upload accounting are in Postgres. Rate limits and concurrent download controls are per process. A multi-instance deployment needs a shared rate limiter. Secure cookies require HTTPS in production. The application has password login, no email verification, self-service password recovery or email sending. Add an email provider and recovery workflow if needed before onboarding public members. Review privacy, licensing, backups and your host's service limits before a public launch.

## Cost controls

The default application limits are 9,000,000,000 bytes including previews and outstanding cleanup, 800,000 write operations and 8,000,000 read operations per app counter cycle. Lower them in .env if desired. The server reserves usage before calls and disables SDK retries. Failed reads and writes can therefore still consume app quota. Stored bytes never reset. Read/write counters use calendar months on BILLING_DAY, clamped in shorter months. Provider billing dates may drift.

Studio's Pause blocks new app reads and uploads to object storage. Deletes and cleanup remain enabled. R2_PAUSED=true overrides Studio after restart. Cached images and bundled samples can still show. Neither a pause nor a budget alert stops billing for existing storage, other applications, direct API use, existing requests or usage outside this database. These safeguards cannot guarantee a $5 invoice ceiling. Set provider alerts, check billing independently and keep the bucket private. See [R2 pricing](https://developers.cloudflare.com/r2/pricing/) and [budget alerts](https://developers.cloudflare.com/billing/manage/budget-alerts/).

## Checks and troubleshooting

- Run `npm test` and `npm run build` before pushing. Tests use isolated embedded Postgres and simulated object storage. One test intentionally generates a storage error to check rollback.
- Missing settings means your cloud configuration is incomplete. For local-only testing remove the cloud variables from the process and move .env outside the project, keeping it private.
- An invalid origin means APP_ORIGIN must match the browser origin exactly. If a session expires, sign in again.
- The gallery can show static sample images without proving your R2 credentials work. Use the optional test or upload a complete real set to verify storage.
- Check your Neon connection and role if schema creation fails. A failing R2 delete leaves a retryable entry. Restore bucket permissions and select Retry cleanup.
- Source entry points are src/main.jsx, src/ui.jsx, src/Admin.jsx, server/index.js, server/app.js, server/schema.sql, server/images.js and server/storage.js. Keep the lockfile for reproducible installs.
