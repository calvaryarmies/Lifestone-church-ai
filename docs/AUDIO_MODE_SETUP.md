# Audio Mode Setup (`BIBLE_BRAIN_API_KEY`)

Lifestone's optional **Audio Mode** streams synchronized chapter audio, verse-level timestamps, and matching Scripture text from **Faith Comes By Hearing / Bible Brain** (`https://4.dbt.io/api`, v4).

## 1. Local Development (`.env`)
Never commit real API keys to git. Create a gitignored `.env` file in the project root:

```dotenv
BIBLE_BRAIN_API_KEY="your_bible_brain_v4_api_key_here"
```

Alternatively, users or church media operators can paste an override key directly at runtime under **Settings → API Keys → Bible Brain API Key**.

If no key is present at build time or in Settings, Audio Mode displays a clear **"Audio Mode is not configured"** screen and makes zero API requests, while Default Lifestone and offline World Mode work normally.

## 2. Configuring GitHub Actions Secrets for Releases
To ship official Lifestone installers with Audio Mode pre-configured:

1. Open the GitHub repository (`calvaryarmies/Lifestone-church-ai`) → **Settings → Secrets and variables → Actions**.
2. Click **New repository secret**:
   - **Name**: `BIBLE_BRAIN_API_KEY`
   - **Secret**: *(paste your Faith Comes By Hearing Bible Brain v4 key)*
3. `.github/workflows/release.yml` injects `BIBLE_BRAIN_API_KEY: ${{ secrets.BIBLE_BRAIN_API_KEY }}` during `Build Tauri`, which Vite reads via `envPrefix: ["VITE_", "TAURI_ENV_*", "BIBLE_BRAIN_"]`.

## 3. Faith Comes By Hearing Content & Storage Rules Enforced
- **Free to users**: Audio Mode is 100% free with zero paywalls.
- **Same-version pairing**: Text and audio are strictly paired from filesets belonging to the same `bibleId`.
- **Stream-unless-downloadable**: Audio and text are kept strictly in ephemeral memory unless the fileset ID appears in `GET /api/download/list` for the configured API key.
- **Copyright & Attribution**: Active Bible copyrights from `GET /api/bibles/filesets/{fileset_id}/copyright` plus `"Source: Faith Comes By Hearing / Bible Brain"` are shown on the `(i)` info popover, Audio Mode console, and Credits Slide.
- **Rate limit**: In-memory catalog caching, request deduplication, sliding-window rate budgeting (`< 1,500 requests / 5 minutes`), and exponential backoff on `HTTP 429`.
