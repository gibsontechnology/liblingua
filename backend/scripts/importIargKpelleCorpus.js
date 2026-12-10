/**
 * Imports the saved IARG-UF English–Kpelle Corpus as Kpelle source items with
 * English translations credited to the corpus itself (a non-login,
 * external-source account). Idempotent: re-running adds only what is missing.
 *
 *   node backend/scripts/importIargKpelleCorpus.js            # import
 *   node backend/scripts/importIargKpelleCorpus.js --dry-run  # counts only
 */
const {
  EXTERNAL_SOURCE_ACCOUNT, loadRows, buildItems, toRecords,
} = require('../src/services/iargKpelleImport');

const BATCH = 500;
const chunk = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

async function main() {
  const rows = loadRows();
  const records = toRecords(buildItems(rows));
  const words = records.filter((r) => r.sample.provenance_metadata.unit === 'word').length;
  const withAlternatives = records.filter((r) => r.translation.alternative_translation).length;
  console.log(`IARG Kpelle corpus: ${rows.length} upstream rows -> ${records.length} Kpelle items (${records.length - words} sentences, ${words} words/phrases, ${withAlternatives} with alternative English).`);
  if (process.argv.includes('--dry-run')) return;

  const prisma = require('../src/utils/prisma');
  try {
    const account = await prisma.contributor.upsert({
      where: { email: EXTERNAL_SOURCE_ACCOUNT.email },
      update: { name: EXTERNAL_SOURCE_ACCOUNT.name, external_source_url: EXTERNAL_SOURCE_ACCOUNT.external_source_url, is_external_source: true },
      create: {
        ...EXTERNAL_SOURCE_ACCOUNT,
        is_external_source: true,
        is_active: false,           // attribution only: cannot sign in
        is_profile_complete: true,
        email_verified: false,
        role: 'CONTRIBUTOR',
      },
    });

    const importedAt = new Date();
    let samplesAdded = 0;
    for (const batch of chunk(records, BATCH)) {
      const result = await prisma.englishSample.createMany({
        data: batch.map((r) => ({ ...r.sample, translation_count: 1, imported_at: importedAt })),
        skipDuplicates: true,
      });
      samplesAdded += result.count;
    }

    const hashes = records.map((r) => r.sample.text_hash);
    const samples = [];
    for (const batch of chunk(hashes, BATCH)) {
      samples.push(...await prisma.englishSample.findMany({ where: { text_hash: { in: batch } }, select: { id: true, text_hash: true } }));
    }
    const sampleIdByHash = new Map(samples.map((s) => [s.text_hash, s.id]));
    const existing = new Set((await prisma.translation.findMany({
      where: { contributor_id: account.id, target_language: 'english' },
      select: { sample_id: true },
    })).map((t) => t.sample_id));

    const pending = records
      .map((r) => ({ r, sampleId: sampleIdByHash.get(r.sample.text_hash) }))
      .filter(({ sampleId }) => sampleId && !existing.has(sampleId));

    let translationsAdded = 0;
    for (const batch of chunk(pending, BATCH)) {
      await prisma.translation.createMany({
        data: batch.map(({ r, sampleId }) => ({
          sample_id: sampleId,
          contributor_id: account.id,
          ...r.translation,
          review_state: 'PENDING_REVIEW',
          current_revision: 1,
          linguistic_metadata_complete: false,
        })),
        skipDuplicates: true,
      });
      const created = await prisma.translation.findMany({
        where: { contributor_id: account.id, target_language: 'english', sample_id: { in: batch.map((p) => p.sampleId) } },
        select: { id: true, translated_text: true, alternative_translation: true, annotation_notes: true },
      });
      await prisma.translationRevision.createMany({
        data: created.map((t) => ({
          translation_id: t.id,
          revision_no: 1,
          translated_text: t.translated_text,
          alternative_translation: t.alternative_translation,
          annotation_notes: t.annotation_notes,
          change_reason: 'Imported from upstream dataset',
          created_by: account.id,
        })),
        skipDuplicates: true,
      });
      translationsAdded += created.length;
    }

    console.log(`IARG Kpelle corpus ready: ${samplesAdded} Kpelle items and ${translationsAdded} English translations added (${records.length - samplesAdded} items already present).`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('IARG Kpelle corpus import failed:', error);
  process.exitCode = 1;
});
