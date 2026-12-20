# Battle1 Audio Pack — Samurai Sengoku (Three Kingdoms)

Semua suara disintesis dari nol (numpy/scipy) — 100% original, bebas copyright.

## Cara pakai di game

1. **Suara di dalam game** — file `samurai_sengoku.audio.json` berisi `music` + `sfx`
   dalam format yang dimengerti `audio.ts` / `snesMidi.ts` (`setThemeAudio`).
   Isinya sudah digabung ke `data/voxel-themes/samurai_sengoku.json` di PC Ryan
   (backup asli: `samurai_sengoku.json.bak-20261217`). Refresh halaman game dan
   musik battle/menu + SFX tema akan bunyi.
2. **File MP3/WAV** — TIDAK dipakai engine game (engine-nya sintesis live via
   Web Audio, bukan file audio). MP3 ini untuk trailer, Reels, dan video devlog.
   File ada di `public/audio/` di PC Ryan.

## File

| File | Keterangan | Durasi |
|---|---|---|
| `sfx/war_drum.mp3` | Gendang perang — 1 pukulan taiko dalam | 0.85s |
| `sfx/war_horn.mp3` | Tanduk perang — tiupan panjang | 1.50s |
| `sfx/horn_charge.mp3` | Tanduk serang — 3 nada naik | 1.50s |
| `sfx/sword_clash.mp3` | Denting pedang — metal + ring | 0.20s |
| `sfx/sword_swing.mp3` | Ayunan pedang — whoosh | 0.32s |
| `sfx/arrow_shot.mp3` | Tembakan panah — volley 3 anak panah | 0.45s |
| `sfx/arrow_hit.mp3` | Panah kena sasaran — thud kayu | 0.09s |
| `sfx/march_steps.mp3` | Langkah pasukan — 4 langkah berbaris | 1.05s |
| `sfx/ui_click.mp3` | Klik UI | 0.05s |
| `sfx/select_unit.mp3` | Pilih unit — blip naik | 0.09s |
| `sfx/explosion.mp3` | Ledakan api / artileri — boom + crackle | 1.25s |
| `sfx/collapse.mp3` | Bangunan runtuh — boom + rumble | 1.00s |
| `sfx/build_hammer.mp3` | Palu bangun — 2 ketukan kayu | 0.55s |
| `sfx/gold_coin.mp3` | Koin emas — ding 2 nada | 0.50s |
| `sfx/victory.mp3` | Stinger menang — fanfare pentatonik | 2.40s |
| `sfx/defeat.mp3` | Stinger kalah — frase turun minor | 2.40s |
| `music/battle_loop.mp3` | Musik battle — loop 64 detik, 120 BPM | 64.0s |
| `music/menu_theme.mp3` | Musik menu — 45 detik, 96 BPM, tenang | 45.0s |
| `music/victory.mp3` | Musik menang — fanfare 9,6 detik | 9.6s |
| `music/defeat.mp3` | Musik kalah — 12 detik | 12.0s |

## Slot SFX di engine (`ThemeSfxSlot`)

| Slot | Bunyi | Dipakai saat |
|---|---|---|
| `drum` | war_drum | battle mulai / gendang |
| `horn` | war_horn | seruan perang |
| `melee` | sword_clash | pasukan dekat beradu |
| `ranged` | arrow_shot | volley panah |
| `directArtillery` | arrow_shot | artileri langsung |
| `heavyArtillery` | explosion | siege / ledakan |
| `collapse` | collapse | bangunan runtuh |
| `click` | ui_click | klik UI |

## Slot musik di engine (`ThemeMusicSlot`)

| Slot | Lagu |
|---|---|
| `menu` | menu_theme — 96 BPM, 6 bar loop |
| `battle` | battle_loop — 120 BPM, 32 bar loop |
| `victory` | victory — fanfare, sekali main |
| `defeat` | defeat — frase turun, sekali main |
