const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const {
  SOURCE_DIR, buildItems, toRecords, loadRows, kpelleTextHash, difficultyFor,
} = require('../services/iargKpelleImport');
const { exactTextHash } = require('../services/sourceProvenanceService');

const row = (file, index, kpe, en, unit = 'sentence') => ({ file, index, unit, kpe, en });

describe('IARG Kpelle import', () => {
  it('prefers the v2 rendering and keeps distinct English as alternatives', () => {
    const items = buildItems([
      row('kpe_sentences_v2.json', 0, 'Ŋuŋ káa sólii', 'My head is hurting'),
      row('kpe_sentences_v1.json', 7, 'ŋuŋ káa sólii', 'my head is hurting'),
      row('kpe_sentences_v1.json', 9, 'ŋuŋ káa sólii.', 'I have a headache'),
    ]);
    expect(items).toHaveLength(1);
    expect(items[0].kpe).toBe('Ŋuŋ káa sólii');
    expect(items[0].en).toBe('My head is hurting');
    expect(items[0].alternatives).toEqual(['I have a headache']);
    expect(items[0].upstream).toEqual(['kpe_sentences_v2.json#0', 'kpe_sentences_v1.json#7', 'kpe_sentences_v1.json#9']);
  });

  it('builds Kpelle -> English records that are not release eligible', () => {
    const [record] = toRecords(buildItems([row('kpe_words_v2.json', 3, 'Kêre', 'Kitchen', 'word')]));
    expect(record.sample).toMatchObject({
      text: 'Kêre',
      source_language: 'kpelle',
      domain: 'general',
      source_kind: 'DATASET_IMPORT',
      source_license: 'Apache-2.0',
      copyright_status: 'LICENSED',
      source_release_eligible: false,
      source_record_id: 'kpe_words_v2.json#3',
    });
    expect(record.translation).toMatchObject({ target_language: 'english', translated_text: 'Kitchen', alternative_translation: null });
  });

  it('namespaces Kpelle hashes away from English prompts', () => {
    expect(kpelleTextHash('Ma')).not.toBe(exactTextHash('Ma'));
  });

  it('grades difficulty by length', () => {
    expect(difficultyFor('E li daai su.')).toBe('easy');
    expect(difficultyFor('one two three four five six seven')).toBe('medium');
    expect(difficultyFor(new Array(20).fill('w').join(' '))).toBe('hard');
  });

  it('reads the committed snapshot whose bytes match the recorded checksums', () => {
    const expected = {
      'kpe_sentences_v1.json': '4885c9bd33e52e6063907a25441eb2fa7c4fbc463059075f94feac5dee951651',
      'kpe_sentences_v2.json': '160d7ba5414dafd6cd0b9d107a4b4e5c81f92e15f0e6a4f6dede7aed77d0f52a',
      'kpe_words_v1.json': '73a0b7d880f40c5836a7cfb321886d89e248777b1ca17a24b7ea398274ab65a4',
      'kpe_words_v2.json': '342b0f70ee9b3da682476b34766258c75860ef0a30b35ba7517d09234f1f454b',
    };
    for (const [file, sha] of Object.entries(expected)) {
      const digest = crypto.createHash('sha256').update(fs.readFileSync(path.join(SOURCE_DIR, 'raw', file))).digest('hex');
      expect(digest).toBe(sha);
    }
    const records = toRecords(buildItems(loadRows()));
    expect(records).toHaveLength(2979);
    expect(new Set(records.map((r) => r.sample.text_hash)).size).toBe(records.length);
  });
});
