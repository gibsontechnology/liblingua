# IARG-UF English–Kpelle Corpus (third-party source snapshot)

Unmodified snapshot of a public Hugging Face dataset, kept so every LibLingua
import from it can be traced back to the exact bytes it came from.

| Field | Value |
|---|---|
| Dataset | [`IARG-UF/English-Kpelle-Corpus`](https://huggingface.co/datasets/IARG-UF/English-Kpelle-Corpus) |
| Publisher | IARG-UF (Hugging Face organisation) |
| Revision | `514f8882134e7a7145f8c5da129ae50dddd17d1e` (last modified 2025-02-19) |
| Retrieved | 2026-12-09 |
| License | Apache License 2.0 — full text in `LICENSE-APACHE-2.0.txt` |
| Format | JSON arrays of `{ "en": "...", "kpe": "..." }` |
| Language | Kpelle (`kpe`), paired with English |

The upstream dataset card contains only the license; it names no authors,
collection method, speakers, or orthography. Treat the Kpelle spelling and
tone marking as **unreviewed** until a Kpelle linguist has checked it.

## Files (`raw/`, byte-for-byte as downloaded)

| File | Rows | SHA-256 |
|---|---|---|
| `kpe_sentences_v1.json` | 1,518 | `4885c9bd33e52e6063907a25441eb2fa7c4fbc463059075f94feac5dee951651` |
| `kpe_sentences_v2.json` | 2,005 | `160d7ba5414dafd6cd0b9d107a4b4e5c81f92e15f0e6a4f6dede7aed77d0f52a` |
| `kpe_words_v1.json` | 1,181 | `73a0b7d880f40c5836a7cfb321886d89e248777b1ca17a24b7ea398274ab65a4` |
| `kpe_words_v2.json` | 1,229 | `342b0f70ee9b3da682476b34766258c75860ef0a30b35ba7517d09234f1f454b` |

`v2` is a capitalised and punctuated revision of `v1`. Ignoring case and
punctuation, 1,488 of the 1,499 distinct `v1` sentence pairs and all `v1`
word pairs also appear in `v2`, giving about 1,988 distinct sentence pairs
and 1,177 distinct word/phrase pairs in total.

## Attribution

Contains data from the IARG-UF English–Kpelle Corpus, licensed under the
Apache License 2.0. LibLingua imports and any derived releases must keep this
notice and the license text, and must state that the data was modified
(re-oriented as Kpelle → English, deduplicated, reviewed).
