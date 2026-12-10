jest.mock('../utils/prisma', () => ({
  language: { findMany: jest.fn() },
  englishSample: {
    count:   jest.fn(),
    groupBy: jest.fn(),
  },
  contributor: { count: jest.fn() },
  translation:  { aggregate: jest.fn(), groupBy: jest.fn(), count: jest.fn() },
  $queryRaw: jest.fn(),
}));

const prisma = require('../utils/prisma');
const { getStats } = require('../controllers/statsController');

function mockRes() {
  const res = {};
  res.json   = jest.fn();
  res.status = jest.fn().mockReturnValue(res);
  return res;
}

function setupMocks({
  samples        = 50,
  contributors   = 5,
  perLang        = [],
  avgQuality     = null,
  lockedByLang   = [],
  domainBreakdown = [],
} = {}) {
  prisma.language.findMany.mockResolvedValue(
    ['kpelle', 'bassa', 'grebo', 'vai', 'mende', 'loma', 'krahn', 'dan']
      .map((value) => ({ value }))
  );
  prisma.englishSample.count.mockResolvedValue(samples);
  prisma.contributor.count.mockResolvedValue(contributors);
  const totals = perLang.map((row) => ({
    target_language: row.target_language,
    _count: { _all: row.total },
  }));
  const validated = perLang.filter((row) => row.validated).map((row) => ({
    target_language: row.target_language,
    _count: { _all: row.validated },
  }));
  const locked = lockedByLang.flatMap((row) => Array.from(
    { length: row.locked_count },
    (_, i) => ({ sample_id: `${row.target_language}-${i}`, target_language: row.target_language, _count: { _all: 3 } })
  ));
  prisma.translation.groupBy
    .mockResolvedValueOnce(totals)
    .mockResolvedValueOnce(validated)
    .mockResolvedValueOnce(locked)
    .mockResolvedValueOnce([]);
  prisma.translation.count.mockResolvedValue(0);
  prisma.translation.aggregate.mockResolvedValue({ _avg: { quality_score: avgQuality } });
  prisma.englishSample.groupBy.mockResolvedValue(domainBreakdown);
}

beforeEach(() => jest.clearAllMocks());

describe('getStats', () => {
  test('returns correct top-level shape', async () => {
    setupMocks();
    const res = mockRes();
    await getStats({}, res, jest.fn());
    const body = res.json.mock.calls[0][0];
    expect(body).toHaveProperty('total_samples');
    expect(body).toHaveProperty('total_contributors');
    expect(body).toHaveProperty('total_translations');
    expect(body).toHaveProperty('average_quality_score');
    expect(body).toHaveProperty('per_language');
    expect(body).toHaveProperty('domain_breakdown');
  });

  test('reflects DB counts correctly', async () => {
    setupMocks({ samples: 100, contributors: 12 });
    const res = mockRes();
    await getStats({}, res, jest.fn());
    const body = res.json.mock.calls[0][0];
    expect(body.total_samples).toBe(100);
    expect(body.total_contributors).toBe(12);
  });

  test('per_language contains all 8 languages as keys', async () => {
    setupMocks();
    const res = mockRes();
    await getStats({}, res, jest.fn());
    const { per_language } = res.json.mock.calls[0][0];
    const EXPECTED = ['kpelle', 'bassa', 'grebo', 'vai', 'mende', 'loma', 'krahn', 'dan'];
    for (const lang of EXPECTED) {
      expect(per_language).toHaveProperty(lang);
    }
  });

  test('per_language defaults to zeros when no translations exist', async () => {
    setupMocks();
    const res = mockRes();
    await getStats({}, res, jest.fn());
    const { per_language } = res.json.mock.calls[0][0];
    expect(per_language.kpelle).toEqual({ total: 0, validated: 0, locked_samples: 0, source_items: 0 });
  });

  test('per_language merges translation counts correctly', async () => {
    setupMocks({
      perLang: [
        { target_language: 'kpelle', total: 42, validated: 30 },
        { target_language: 'bassa',  total: 10, validated: 5 },
      ],
      lockedByLang: [
        { target_language: 'kpelle', locked_count: 7 },
      ],
    });
    const res = mockRes();
    await getStats({}, res, jest.fn());
    const { per_language } = res.json.mock.calls[0][0];
    expect(per_language.kpelle).toEqual({ total: 42, validated: 30, locked_samples: 7, source_items: 0 });
    expect(per_language.bassa).toEqual({ total: 10, validated: 5, locked_samples: 0, source_items: 0 });
    expect(per_language.grebo).toEqual({ total: 0, validated: 0, locked_samples: 0, source_items: 0 });
  });

  test('total_translations sums all language totals', async () => {
    setupMocks({
      perLang: [
        { target_language: 'kpelle', total: 10, validated: 0 },
        { target_language: 'bassa',  total: 5,  validated: 0 },
      ],
    });
    const res = mockRes();
    await getStats({}, res, jest.fn());
    expect(res.json.mock.calls[0][0].total_translations).toBe(15);
  });

  test('ignores unknown language in DB rows (no crash)', async () => {
    setupMocks({
      perLang: [{ target_language: 'elvish', total: 99, validated: 0 }],
    });
    const res  = mockRes();
    const next = jest.fn();
    await getStats({}, res, next);
    expect(next).not.toHaveBeenCalled();
    expect(res.json).toHaveBeenCalled();
  });

  test('average_quality_score is null when no scored translations', async () => {
    setupMocks({ avgQuality: null });
    const res = mockRes();
    await getStats({}, res, jest.fn());
    expect(res.json.mock.calls[0][0].average_quality_score).toBeNull();
  });

  test('domain_breakdown maps groupBy result correctly', async () => {
    setupMocks({
      domainBreakdown: [
        { domain: 'health',  _count: { id: 10 } },
        { domain: 'general', _count: { id: 8  } },
      ],
    });
    const res = mockRes();
    await getStats({}, res, jest.fn());
    const { domain_breakdown } = res.json.mock.calls[0][0];
    expect(domain_breakdown).toContainEqual({ domain: 'health',  sample_count: 10 });
    expect(domain_breakdown).toContainEqual({ domain: 'general', sample_count: 8 });
  });

  test('credits Kpelle -> English items to Kpelle', async () => {
    setupMocks({ perLang: [{ target_language: 'kpelle', total: 4, validated: 1 }] });
    prisma.$queryRaw
      .mockResolvedValueOnce([{ language: 'kpelle', target_language: 'english', total: 2979n, validated: 0n, audio: 0n }])
      .mockResolvedValueOnce([{ language: 'kpelle', items: 2979n }]);
    const res = mockRes();
    await getStats({}, res, jest.fn());
    const { per_language, total_translations } = res.json.mock.calls[0][0];
    expect(per_language.kpelle).toMatchObject({ total: 2983, validated: 1, source_items: 2979 });
    expect(total_translations).toBe(2983);
  });

  test('does not double-count when the target language is also tracked', async () => {
    setupMocks({ perLang: [{ target_language: 'english', total: 2979 }] });
    prisma.language.findMany.mockResolvedValue(['kpelle', 'english'].map((value) => ({ value })));
    prisma.$queryRaw
      .mockResolvedValueOnce([{ language: 'kpelle', target_language: 'english', total: 2979n, validated: 0n, audio: 0n }])
      .mockResolvedValueOnce([{ language: 'kpelle', items: 2979n }]);
    const res = mockRes();
    await getStats({}, res, jest.fn());
    const { per_language, total_translations } = res.json.mock.calls[0][0];
    expect(per_language.kpelle.total).toBe(2979);
    expect(per_language.english.total).toBe(2979);
    expect(total_translations).toBe(2979);
  });

  test('calls next(err) on prisma failure', async () => {
    prisma.englishSample.count.mockRejectedValue(new Error('DB down'));
    const next = jest.fn();
    await getStats({}, mockRes(), next);
    expect(next).toHaveBeenCalledWith(expect.any(Error));
  });
});
