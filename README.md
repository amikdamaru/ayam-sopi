# AYAM SOPI

Game susun kata bahasa Indonesia (Progressive Web App). Ambil huruf dari papan 6×6, susun menjadi
kata KBBI, dan pecahkan 36 tile kuning untuk mengumpulkan 36 anak ayam, dengan batas waktu
**17 detik per kata**.

- Tanpa backend, tanpa login, tanpa API eksternal: seluruh gameplay berjalan di browser.
- Kamus lokal: 47.260 kata dari *WordList::ID::KBBI* ([sumber & lisensi](data/kbbi/SOURCE.md)).
- Progres tersimpan otomatis di IndexedDB.
- Bisa di-install di Android dan dimainkan offline.

## Menjalankan

```bash
npm install
npm run dev        # mode pengembangan  -> http://localhost:5173
npm run build      # build produksi ke dist/ (+ dist/sw.js otomatis)
npm run preview    # sajikan dist/        -> http://localhost:4173
npm test           # unit test (Vitest)
npm run test:e2e   # uji end-to-end di Chrome (jalankan `npm run preview` dulu)
```

Service Worker hanya aktif di build produksi (`build` + `preview`, atau hosting statis apa pun).
Hasil `dist/` bisa ditaruh di hosting statis HTTPS mana saja; semua path relatif.

**GitHub Pages:** workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) mem-build dan mem-publish `dist/` setiap push ke `main`.
Syarat sekali saja: *Settings → Pages → Build and deployment → Source* = **GitHub Actions**
(jangan "Deploy from a branch", karena itu menyajikan `index.html` sumber sehingga layar putih).

### Install di Android

1. Sajikan `dist/` lewat **HTTPS** (atau `localhost`).
2. Buka di **Chrome Android**, tunggu sampai layar "MAIN" muncul (semua aset & kamus ter-cache).
3. Menu ⋮ → **Instal aplikasi** / **Tambahkan ke layar utama**.
4. Buka dari ikon AYAM SOPI. Aplikasi berjalan *standalone* dan bisa dimainkan tanpa internet.

## Aturan singkat

| Aturan | Nilai |
|---|---|
| Papan | 6×6, semua tile awal **primary** (kuning) |
| Pemilihan | bebas dari posisi mana saja, urutan = urutan ketukan; huruf terpilih menjadi bayangan pudar di grid; ketuk huruf di bar atas **atau** bayangannya di grid untuk mengembalikan |
| Kata valid | ≥ 3 huruf, ada di kamus, belum dipakai di ronde ini, memakai **≥ 1 tile kuning** |
| Kata valid → | tile pecah, tiap tile kuning = 1 anak ayam, posisi kosong diisi tile **secondary** (ungu), timer kembali penuh (17 detik) |
| Kata ditolak → | tile kembali ke tempatnya, induk ayam marah, timer **tidak** direset |
| Awal level | timer penuh dan **belum berjalan** sampai pemain mengetuk huruf pertama (setelah MAIN, LANJUTKAN, ULANGI RONDE) |
| Timer 0 | Game Over (Mahkota tetap, Buku tetap) → ULANGI RONDE |
| 36/36 anak ayam | Stage Clear, Mahkota +1 → LANJUTKAN |
| Mahkota | jumlah ronde yang berhasil diselesaikan; Ronde = Mahkota + 1 |
| Buku | jumlah kata unik yang pernah berhasil dipakai (tersimpan langsung) |

Saat aplikasi masuk background, atau panel Pengaturan/Buku dibuka, timer berhenti; saat kembali,
timer mulai lagi dari 17 detik. Setelah seluruh 36 tile kuning pecah, timer berhenti sambil menunggu anak
ayam terakhir sampai ke induk.

## Struktur

```
public/
  assets/tiles/primary/A–Z.png      26 tile kuning   (128×128, hasil crop spritesheet)
  assets/tiles/secondary/A–Z.png    26 tile ungu
  assets/chicken/mother/            idle.png success.png angry.png (kanvas seragam, transparan)
  assets/chicken/baby/              flapping.png idle.png
  assets/ui/stage-clear.png         logo Stage Clear (dioptimasi)
  audio/audio.mp3                   BGM
  dict/kbbi.txt                     kamus gameplay (1 kata per baris)
  icons/                            ikon PWA 192/512/maskable/apple/favicon
  manifest.webmanifest
src/
  config.js                         konstanta & path aset
  game/store.js                     mesin game (sumber kebenaran state, submit atomik)
  game/board.js                     generasi papan, penggantian secondary, jaminan papan bisa dimainkan
  game/letters.js                   distribusi huruf berbobot dari frekuensi kamus
  game/words.js                     normalisasi & validasi kata
  game/timer.js                     countdown berbasis deadline (performance.now), tanpa drift
  game/fx.js                        animasi pecah, partikel, anak ayam terbang
  game/yardLayout.js                36 posisi anak ayam di sekitar induk
  services/dictionary.js            loader kamus (Set) + indeks huruf
  services/storage.js               IndexedDB (transaksi tunggal, antrean tulis)
  services/audio.js                 BGM + SFX sintesis Web Audio
  services/pwa.js                   registrasi Service Worker
  hooks/useMotherExpression.js      ekspresi induk ayam (idle/success/angry)
  components/                       UI React (Header, Yard, Grid, SelectedBar, TimerBar, Modals, …)
scripts/
  process-assets.mjs                memotong spritesheet di raw/ menjadi aset individual
  build-dictionary.mjs              normalisasi data/kbbi → public/dict/kbbi.txt
  sw-template.js                    template Service Worker (diisi daftar precache saat build)
raw/                                spritesheet & ilustrasi asli
data/kbbi/                          daftar kata sumber + lisensi
tests/game.test.js                  unit test (aturan, papan, timer, store, IndexedDB)
tests/e2e.mjs                       uji end-to-end di Chrome sungguhan
```

## Penyimpanan (IndexedDB `ayam-sopi`)

| Store | Kunci | Isi |
|---|---|---|
| `kv` | `profile` | `{ crown, audio: { bgm, sfx, bgmVolume, sfxVolume } }` |
| `kv` | `round` | ronde aktif: nomor, status (`playing`/`finishing`/`cleared`/`gameover`), 36 tile `{id, letter, kind}`, tile terpilih, kata terpakai, jumlah primary pecah & anak ayam, sisa timer |
| `book` | kata | `{ word, foundAt, round }` satu record per kata unik |

- Setiap perubahan penting (pilih/kembalikan tile, kata valid, anak ayam sampai, game over,
  stage clear, pengaturan) langsung disimpan. Kata baru di Buku ditulis **dalam transaksi yang sama**
  dengan state ronde.
- Penulisan diantrekan berurutan; tiap penulisan adalah satu transaksi `kv` + `book`.
- Status `cleared` dan Mahkota +1 ditulis dalam satu transaksi, jadi refresh tidak pernah menambah Mahkota dua kali.
- Saat dibuka ulang: ronde, papan, kata terpakai, anak ayam, Mahkota, dan Buku dipulihkan; anak ayam
  yang sedang terbang dianggap sudah sampai; timer mulai lagi dari 17 detik; Game Over/Stage Clear
  ditampilkan kembali bila itu kondisi terakhirnya.
- Pengaturan → *Reset seluruh progres* (dengan konfirmasi) menghapus semuanya.

## Aset

Spritesheet asli ada di `raw/`. `npm run assets` memotongnya ulang:

- Tile: baris & batas kolom dideteksi dari celah sudut membulat; background putih dihapus (flood fill
  dari tepi + anti-alias). Lebar tile asli berbeda-beda (102–132 px), jadi badan tile diperlebar
  secara horizontal *di luar huruf* (3-slice), sehingga semua tile seragam tanpa huruf terdistorsi.
- Induk & anak ayam: dipotong per karakter dan diletakkan di kanvas seragam dengan acuan dasar dan
  pusat badan yang sama, sehingga pergantian ekspresi tidak membuat karakter meloncat. Bayangan lantai
  anak ayam dihapus agar tidak ikut terbang.
- Logo Stage Clear: hanya di-resize dan dikompresi (latar vignette transparan asli dipertahankan).
