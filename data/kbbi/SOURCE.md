# Sumber dataset kamus

| | |
|---|---|
| Dataset | `WordList::ID::KBBI` versi 0.050 (rilis 2020-05-22) |
| Isi | Daftar kata dari *Kamus Besar Bahasa Indonesia* — hanya kata, tanpa definisi |
| Penulis | perlancar (perlancar@cpan.org) |
| Distribusi | CPAN — https://metacpan.org/release/WordList-ID-KBBI |
| Repositori | https://github.com/perlancar/perl-WordList-ID-KBBI |
| Unduhan | https://cpan.metacpan.org/authors/id/P/PE/PERLANCAR/WordList-ID-KBBI-0.050.tar.gz |
| Lisensi | "This is free software; you can redistribute it and/or modify it under the same terms as the Perl 5 programming language system itself." (Artistic License 1.0 **atau** GPL 1+), teks lengkap: [`LICENSE`](LICENSE) |

`WordList-ID-KBBI-0.050.txt` adalah bagian `__DATA__` dari `lib/WordList/ID/KBBI.pm`
tanpa perubahan (47.300 baris).

## Normalisasi untuk gameplay

`npm run dict` (`scripts/build-dictionary.mjs`) menghasilkan `public/dict/kbbi.txt`:

1. trim spasi, normalisasi Unicode NFC, ubah ke huruf besar;
2. buang baris kosong dan duplikat (40 entri berhuruf kapital seperti `Adam` digabung);
3. buang entri di luar A–Z (tidak ada pada versi ini).

Tidak ada stemming, lemmatisasi, atau penambahan imbuhan. Hasil: **47.260 kata unik**, 414.073 byte.
