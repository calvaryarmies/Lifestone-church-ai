# Lifestone World Mode Catalog & Pack Builder

World Mode keeps Lifestone's bundled database (`data/lifestone.db`) completely untouched.
Each language pack is an isolated, read-only `.sqlite` file signed with a canonical SHA-256 content checksum (`LIFESTONE-WORLD-PACK-V1`).

## Build a Cleared Pack

`bun run build:pack` converts an eBible USFM folder, VPL file, or JSON export into a verified `.sqlite` pack and **refuses** to build without full license/credit metadata and `--cleared true`:

```powershell
bun run build:pack `
  --input path/to/usfm-dir `
  --format usfm `
  --output world-catalog/packs/yor-open.sqlite `
  --id yor-open `
  --abbr YOR `
  --name "Biblica® Open Yoruba Contemporary Bible" `
  --language yo `
  --language-name "Yorùbá" `
  --countries "NG,BJ" `
  --license-name "CC BY-SA 4.0" `
  --license-text "..." `
  --credit-text "..." `
  --source-url "https://ebible.org/Scriptures/details.php?id=yor" `
  --release-date "2025-06-25" `
  --pack-version "1.0.0" `
  --cleared true
```

## Hosting on GitHub Releases (`world-catalog-v1`)

1. Upload `world-catalog/catalog.json` and each `.sqlite` asset in `world-catalog/packs/` to the GitHub Release tagged `world-catalog-v1` on `calvaryarmies/Lifestone-church-ai`.
2. Lifestone only lists entries with `"cleared": true`, and verifies both file size + SHA-256 + internal SQLite integrity before installing.
3. Churches without reliable internet can share verified `.sqlite` pack files over USB or WhatsApp and use **Import Pack (.sqlite)** — Lifestone stages the file in an isolated quarantine first, rejects triggers/views/tampering, and displays the full license & credit before accepting.
