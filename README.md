<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/94937a37-787a-4877-9c31-8aba0f319188

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Balance Arena (balancing unit berbasis data)

Alat headless untuk membalance 12 unit skirmish memakai engine battle yang
sebenarnya (API Balance Lab di `siegeEngine.ts`) — tanpa browser:

```bash
npm run balance:arena     # ~880 battle otomatis (matriks duel 12x12 + camp, seeds=10) → data/balance/arena-results.json
npm run balance:report    # analisis → data/balance/balance-report.md + report.json
```

Laporan berisi red flags siap ditindaklanjuti agen AI: DOMINAN / DIDOMINASI
(win rate ekstrem), TANPA COUNTER / TANPA NICHE (graf RPS), MIRROR BIAS, STOMP
(battle < 25 dtk), STALEMATE (timeout), STUCK (kedua kubu diam — battle
dihentikan dini oleh arena), SIDE BIAS, dan EFISIENSI
(valueKilled/valueLost vs median role). Hasil **deterministik per seed**
(`Math.random` diganti mulberry32, `soundFX` di-stub) sehingga bisa di-diff.

Loop AI balancing: baca red flags → patch kecil (±5–15%, 1–2 stat, 1–2 unit,
di `UNIT_DEFINITIONS` `src/data/campaigns.ts` atau biaya `SKIRMISH_RECRUIT_CATALOG`
`src/engine/siegeEngine.ts`) → jalankan ulang arena+report → bandingkan →
rollback bila memburuk.

Opsi arena: `--seeds N` (default 10), `--timeout SEC` (240), `--dt X` (1/60),
`--only "archer,shieldman"` (subset cepat), `--parallel N` (default 4 shard).
