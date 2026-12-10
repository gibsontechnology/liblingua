const prisma = require('../utils/prisma');

async function getStats(_req, res, next) {
  try {
    const activeLanguages = await prisma.language.findMany({
      where: { is_active: true },
      select: { value: true },
      orderBy: { sort_order: 'asc' },
    });
    const LANGUAGES = activeLanguages.map((l) => l.value);

    const [
      totalSamples,
      totalContributors,
      translationsPerLanguage,
      validatedPerLanguage,
      avgQuality,
      lockedByLanguage,
      domainBreakdown,
      audioCount,
      textOnlyCount,
      totalValidated,
      audioPerLanguage,
      localSourceTranslations,
      localSourceItems,
    ] = await Promise.all([
      prisma.englishSample.count(),
      prisma.contributor.count({ where: { is_active: true } }),
      prisma.translation.groupBy({ by: ['target_language'], _count: { _all: true } }),
      prisma.translation.groupBy({
        by: ['target_language'],
        where: { review_state: 'APPROVED' },
        _count: { _all: true },
      }),
      prisma.translation.aggregate({
        _avg: { quality_score: true },
        where: { quality_score: { not: null } },
      }),
      prisma.translation.groupBy({
        by: ['sample_id', 'target_language'],
        _count: { _all: true },
      }),
      prisma.englishSample.groupBy({ by: ['domain'], _count: { id: true } }),
      // Audio recordings submitted
      prisma.translation.count({ where: { audio_path: { not: null } } }),
      // Text-only (no audio)
      prisma.translation.count({ where: { audio_path: null } }),
      // Total validated
      prisma.translation.count({ where: { review_state: 'APPROVED' } }),
      // Audio count per language
      prisma.translation.groupBy({
        by: ['target_language'],
        where: { audio_path: { not: null } },
        _count: { _all: true },
      }),
      // Items whose source is a local language (e.g. Kpelle -> English) count
      // toward that language; target_language alone would file them as English.
      prisma.$queryRaw`
        SELECT s.source_language AS language,
               t.target_language AS target_language,
               COUNT(*) AS total,
               SUM(CASE WHEN t.review_state = 'APPROVED' THEN 1 ELSE 0 END) AS validated,
               SUM(CASE WHEN t.audio_path IS NOT NULL THEN 1 ELSE 0 END) AS audio
        FROM translations t
        JOIN english_samples s ON s.id = t.sample_id
        WHERE s.source_language <> 'english'
        GROUP BY s.source_language, t.target_language`,
      prisma.$queryRaw`
        SELECT source_language AS language, COUNT(*) AS items
        FROM english_samples
        WHERE source_language <> 'english'
        GROUP BY source_language`,
    ]);

    // Build per-language map
    const langStats = {};
    for (const lang of LANGUAGES) {
      langStats[lang] = { total: 0, validated: 0, locked_samples: 0, source_items: 0 };
    }
    for (const row of translationsPerLanguage) {
      if (langStats[row.target_language]) {
        langStats[row.target_language].total = row._count._all;
      }
    }
    for (const row of validatedPerLanguage) {
      if (langStats[row.target_language]) {
        langStats[row.target_language].validated = row._count._all;
      }
    }
    for (const row of lockedByLanguage) {
      if (row._count._all >= 3 && langStats[row.target_language]) {
        langStats[row.target_language].locked_samples++;
      }
    }
    for (const row of audioPerLanguage) {
      if (langStats[row.target_language]) {
        langStats[row.target_language].audio_count = row._count._all;
      }
    }

    // A translation is counted once in the overall total, even when it also
    // appears under both its source and target language below.
    let totalTranslations = Object.values(langStats).reduce((s, l) => s + l.total, 0);
    for (const row of localSourceTranslations || []) {
      if (!langStats[row.target_language]) totalTranslations += Number(row.total);
      const stats = langStats[row.language];
      if (!stats) continue;
      stats.total += Number(row.total);
      stats.validated += Number(row.validated || 0);
      stats.audio_count = (stats.audio_count || 0) + Number(row.audio || 0);
    }
    for (const row of localSourceItems || []) {
      if (langStats[row.language]) langStats[row.language].source_items = Number(row.items);
    }

    res.json({
      total_samples:         totalSamples,
      total_contributors:    totalContributors,
      total_translations:    totalTranslations,
      total_validated:       totalValidated,
      audio_recordings:      audioCount,
      text_only:             textOnlyCount,
      validation_rate:       totalTranslations > 0
        ? Math.round((totalValidated / totalTranslations) * 100)
        : 0,
      average_quality_score: avgQuality._avg.quality_score,
      per_language: langStats,
      domain_breakdown: domainBreakdown.map((d) => ({
        domain: d.domain,
        sample_count: d._count.id,
      })),
    });
  } catch (err) {
    next(err);
  }
}

module.exports = { getStats };
