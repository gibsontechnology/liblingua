/**
 * Builds LibLingua records from the saved IARG-UF English–Kpelle Corpus
 * snapshot (backend/data/sources/iarg-uf-english-kpelle-corpus), re-oriented as
 * Kpelle source -> English translation.
 *
 * Pure and deterministic so it can be unit-tested; the database writes live in
 * scripts/importIargKpelleCorpus.js.
 */
const fs = require('fs');
const path = require('path');
const { exactTextHash, normaliseSourceText } = require('./sourceProvenanceService');

const SOURCE_DIR = path.join(__dirname, '../../data/sources/iarg-uf-english-kpelle-corpus');
const DATASET = 'IARG-UF/English-Kpelle-Corpus';
const REVISION = '514f8882134e7a7145f8c5da129ae50dddd17d1e';
const DATASET_URL = `https://huggingface.co/datasets/${DATASET}`;
const LICENSE_URL = 'https://www.apache.org/licenses/LICENSE-2.0';
const IMPORTER_VERSION = 'iarg-kpelle-import-v1';
const SOURCE_LANGUAGE = 'kpelle';
const TARGET_LANGUAGE = 'english';

const EXTERNAL_SOURCE_ACCOUNT = {
  email: 'iarg-uf-english-kpelle@sources.liblingua.invalid',
  name: 'IARG-UF English–Kpelle Corpus (Hugging Face)',
  external_source_url: DATASET_URL,
};

// v2 is the cleaned (capitalised, punctuated) revision of v1, so it is read
// first and wins; v1 only contributes pairs that v2 lacks.
const FILES = [
  { file: 'kpe_sentences_v2.json', unit: 'sentence' },
  { file: 'kpe_words_v2.json', unit: 'word' },
  { file: 'kpe_sentences_v1.json', unit: 'sentence' },
  { file: 'kpe_words_v1.json', unit: 'word' },
];

/** Case/punctuation-insensitive key used only for de-duplication. */
function matchKey(text) {
  return normaliseSourceText(text).toLocaleLowerCase('en').replace(/[\s.?!,;:"'“”‘’]+/g, ' ').trim();
}

function difficultyFor(text) {
  const words = normaliseSourceText(text).split(' ').length;
  if (words <= 5) return 'easy';
  if (words <= 12) return 'medium';
  return 'hard';
}

/**
 * Kpelle text hashes are namespaced so a Kpelle item can never collide with an
 * identical-looking English prompt in the shared unique text_hash column.
 */
function kpelleTextHash(text) {
  return exactTextHash(`${SOURCE_LANGUAGE}\n${text}`);
}

function loadRows(sourceDir = SOURCE_DIR) {
  return FILES.flatMap(({ file, unit }) => {
    const rows = JSON.parse(fs.readFileSync(path.join(sourceDir, 'raw', file), 'utf8'));
    return rows.map((row, index) => ({ file, unit, index, en: row.en, kpe: row.kpe }));
  });
}

/**
 * Collapses the upstream rows into one item per distinct Kpelle text. The first
 * English seen (v2, sentences before words) is the translation; other distinct
 * English renderings become `alternatives`.
 */
function buildItems(rows) {
  const byKpelle = new Map();
  for (const row of rows) {
    const kpe = normaliseSourceText(row.kpe);
    const en = normaliseSourceText(row.en);
    if (!kpe || !en) continue;
    const key = matchKey(kpe);
    let item = byKpelle.get(key);
    if (!item) {
      item = { kpe, en, unit: row.unit, origin: row, englishKeys: new Set([matchKey(en)]), alternatives: [], upstream: [] };
      byKpelle.set(key, item);
    } else if (!item.englishKeys.has(matchKey(en))) {
      item.englishKeys.add(matchKey(en));
      item.alternatives.push(en);
    }
    item.upstream.push(`${row.file}#${row.index}`);
  }
  return [...byKpelle.values()];
}

function toRecords(items) {
  return items.map((item) => {
    const sentence = item.unit === 'sentence';
    return {
      sample: {
        text: item.kpe,
        source_language: SOURCE_LANGUAGE,
        domain: sentence ? 'conversational' : 'general',
        difficulty: difficultyFor(item.kpe),
        is_gold_standard: false,
        text_hash: kpelleTextHash(item.kpe),
        source_kind: 'DATASET_IMPORT',
        source_dataset: DATASET,
        source_dataset_version: REVISION,
        source_record_id: `${item.origin.file}#${item.origin.index}`,
        source_url: DATASET_URL,
        source_citation: `IARG-UF English–Kpelle Corpus, Hugging Face (${DATASET}), revision ${REVISION.slice(0, 7)}`,
        source_license: 'Apache-2.0',
        source_license_url: LICENSE_URL,
        copyright_status: 'LICENSED',
        source_usage_restrictions: 'Apache-2.0: keep attribution and license notice and state modifications. Kpelle orthography not yet reviewed by a Kpelle linguist.',
        // Not served or released until a Kpelle linguist has reviewed the text.
        source_release_eligible: false,
        specialist_review_status: 'NOT_REQUIRED',
        original_text: item.origin.kpe,
        importer_version: IMPORTER_VERSION,
        provenance_metadata: {
          unit: item.unit,
          orientation: 'Upstream pairs re-oriented as Kpelle source -> English translation',
          upstream_records: item.upstream,
          upstream_english: item.origin.en,
        },
      },
      translation: {
        target_language: TARGET_LANGUAGE,
        translated_text: item.en,
        alternative_translation: item.alternatives.length ? item.alternatives.join(' | ') : null,
        annotation_notes: `English as published in ${DATASET}@${REVISION.slice(0, 7)} (Apache-2.0); not yet reviewed.`,
      },
    };
  });
}

module.exports = {
  DATASET, REVISION, DATASET_URL, IMPORTER_VERSION, SOURCE_LANGUAGE, TARGET_LANGUAGE,
  EXTERNAL_SOURCE_ACCOUNT, SOURCE_DIR,
  matchKey, difficultyFor, kpelleTextHash, loadRows, buildItems, toRecords,
};
