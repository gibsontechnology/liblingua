import { useState, useEffect, useCallback } from 'react';
import Sidebar from '../components/Sidebar';
import { ErrorBoundary } from '../components/ErrorBoundary';
import {
  getTranslations, getReviewQueue, submitReview,
  getEligibleReviewers, assignReviewers,
} from '../api/translations';
import { getStats } from '../api/stats';
import { useLanguages, LANGUAGES as FALLBACK_LANGUAGES } from '../components/LanguageSelector';
import { listPublished, publishLanguage, unpublishLanguage, deletePublication, syncHuggingFace } from '../api/dataset';
import { getLanguages, createLanguage, updateLanguage, deleteLanguage } from '../api/languages';
import { listUsers, getUserDetail, createUser, updateUserRole, deactivateUser, activateUser, deleteUser, listAuditLogs, updateResearcherProfile } from '../api/admin';
import { listTickets, getTicket, updateTicket, getTicketStats } from '../api/tickets';
import { useAuth } from '../hooks/useAuth';
import { listDonations } from '../api/donations';
import { listCampaigns, createCampaign, updateCampaign, deleteCampaign } from '../api/campaigns';
import ManualTranslateTab from '../components/ManualTranslateTab';
import api from '../api/client';
import ResearchGovernanceTab from '../components/ResearchGovernanceTab';
import ReleaseManagementTab from '../components/ReleaseManagementTab';

const DOMAINS = ['general', 'health', 'legal', 'education', 'news', 'conversational'];

// ── Inline confirm dialog ─────────────────────────────────────────────────────
// Source items can be English (English -> local language) or a local language
// translated into English (e.g. Kpelle -> English from an imported corpus).
const capitalise = (value) => (value ? value.charAt(0).toUpperCase() + value.slice(1) : '');
const sourceLanguageLabel = (t) => capitalise(t.sample?.source_language || 'english');

// Imported rows are credited to the third-party source they came from.
function TranslatorCredit({ contributor, compact = false }) {
  if (!contributor) return null;
  if (contributor.is_external_source) {
    return <>
      <a href={contributor.external_source_url} target="_blank" rel="noreferrer" className="font-semibold text-liberia-blue underline">{contributor.name}</a>
      <span className={`badge bg-amber-100 text-amber-800 ${compact ? 'mt-1 inline-block' : 'ml-1'}`}>Hugging Face source</span>
    </>;
  }
  return <strong>{contributor.name}</strong>;
}

function ConfirmDialog({ message, onConfirm, onCancel, confirmLabel = 'Confirm', danger = false }) {
  return (
    <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm mb-3">
      <p className="font-semibold text-red-800 mb-2">{message}</p>
      <div className="flex gap-2">
        <button
          onClick={onConfirm}
          className={`text-xs font-semibold px-3 py-1.5 rounded-lg text-white ${danger ? 'bg-red-600 hover:bg-red-700' : 'bg-liberia-blue hover:bg-blue-800'}`}
        >
          {confirmLabel}
        </button>
        <button onClick={onCancel} className="btn-secondary text-xs">Cancel</button>
      </div>
    </div>
  );
}

// ── Inline error banner ───────────────────────────────────────────────────────
function ErrorBanner({ message, onDismiss }) {
  if (!message) return null;
  return (
    <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700 flex items-center justify-between">
      <span>{message}</span>
      {onDismiss && (
        <button onClick={onDismiss} className="ml-3 text-red-400 hover:text-red-600 font-bold text-base leading-none">×</button>
      )}
    </div>
  );
}

export default function Admin() {
  const { user: currentUser } = useAuth();
  const isAdminOrAbove = currentUser?.is_admin || ['SUPER_ADMIN','ADMIN'].includes(currentUser?.role);
  const [activeTab, setActiveTab] = useState('governance');

  const ALL_TABS = [
    { id: 'governance',    label: 'Readiness',      group: 'Research', roles: ['SUPER_ADMIN','ADMIN','RESEARCHER'] },
    { id: 'dataset',       label: 'Releases',       group: 'Research', roles: ['SUPER_ADMIN','ADMIN','RESEARCHER'] },
    { id: 'manual',        label: 'Manual Entry',   group: 'Collection', adminOnly: false },
    { id: 'translations',  label: 'Translations',  group: 'Collection', roles: ['SUPER_ADMIN','ADMIN','ANALYST'] },
    { id: 'reviews',       label: 'Review Queue',  group: 'Collection', roles: ['SUPER_ADMIN','ADMIN','MODERATOR','RESEARCHER'] },
    { id: 'import',        label: 'Source Prompts', group: 'Collection', adminOnly: false },
    { id: 'languages',     label: 'Languages',     group: 'Configuration', adminOnly: false },
    { id: 'researchers',   label: 'Researchers',   group: 'People', adminOnly: true  },
    { id: 'contributors',  label: 'Contributors',  group: 'People', adminOnly: true  },
    { id: 'stats',         label: 'Statistics',    group: 'Operations', adminOnly: false },
    { id: 'campaigns',     label: 'Campaigns',     group: 'Operations', adminOnly: false },
    { id: 'support',       label: 'Support',       group: 'Operations', adminOnly: false },
    { id: 'donations',     label: 'Donations',     group: 'Operations', adminOnly: false },
  ];
  const TABS = ALL_TABS.filter((t) =>
    (!t.adminOnly || isAdminOrAbove) && (!t.roles || t.roles.includes(currentUser?.role) || currentUser?.is_admin)
  );
  useEffect(() => {
    if (TABS.length > 0 && !TABS.some((tab) => tab.id === activeTab)) setActiveTab(TABS[0].id);
  }, [currentUser?.role, currentUser?.is_admin]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex min-h-screen bg-gray-50">
      <Sidebar compact />

      <div className="w-52 flex-shrink-0 bg-white border-r border-gray-200 py-6 hidden lg:block">
        <div className="px-4 mb-2">
          <p className="text-[10px] font-bold uppercase tracking-[.2em] text-liberia-red">Admin workspace</p>
        </div>
        <nav className="px-3">
          {TABS.map((t, index) => (
            <div key={t.id}>
              {(index === 0 || TABS[index - 1]?.group !== t.group) && <p className="px-3 pt-4 pb-1.5 text-[10px] font-bold uppercase tracking-widest text-gray-400">{t.group}</p>}
              <button onClick={() => setActiveTab(t.id)}
              className={`w-full text-left px-3 py-2 rounded-lg text-sm font-medium transition-colors
                ${activeTab === t.id ? 'bg-liberia-red/10 text-liberia-red font-bold' : 'text-gray-600 hover:text-gray-900 hover:bg-gray-50'}`}>
              {t.label}
              </button>
            </div>
          ))}
        </nav>
      </div>

      <div className="md:hidden fixed bottom-0 left-0 w-full bg-white border-t border-gray-200 flex z-10 overflow-x-auto">
        {TABS.map((t) => (
          <button key={t.id} onClick={() => setActiveTab(t.id)}
            className={`flex-shrink-0 px-4 py-3 text-xs font-semibold transition-colors
              ${activeTab === t.id ? 'text-liberia-blue border-t-2 border-liberia-blue -mt-px' : 'text-gray-400'}`}>
            {t.label}
          </button>
        ))}
      </div>

      <main className="flex-1 min-w-0 px-5 sm:px-8 xl:px-10 py-8 pb-20 md:pb-8">
        <ErrorBoundary key={activeTab}>
          {activeTab === 'governance'    && <ResearchGovernanceTab onNavigate={setActiveTab} />}
          {activeTab === 'manual'        && <ManualTranslateTab />}
          {activeTab === 'translations'  && <TranslationsTab />}
          {activeTab === 'reviews'       && <ReviewQueueTab />}
          {activeTab === 'import'        && <ImportTab />}
          {activeTab === 'languages'     && <LanguagesTab />}
          {activeTab === 'dataset'       && <ReleaseManagementTab />}
          {activeTab === 'researchers'   && <ResearchersTab />}
          {activeTab === 'contributors'  && <ContributorsTab />}
          {activeTab === 'stats'         && <StatsTab />}
          {activeTab === 'campaigns'     && <CampaignsTab />}
          {activeTab === 'support'       && <SupportTab />}
          {activeTab === 'donations'     && <DonationsTab />}
        </ErrorBoundary>
      </main>
    </div>
  );
}

// ── Translations ──────────────────────────────────────────────────────────────

function TranslationsTab() {
  const apiLangs = useLanguages();
  const langs = apiLangs.length > 0 ? apiLangs : FALLBACK_LANGUAGES;
  const [translations, setTranslations] = useState([]);
  const [meta, setMeta] = useState(null);
  const [page, setPage] = useState(1);
  const [language, setLanguage] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [audioFilter, setAudioFilter] = useState(''); // '' | 'true' | 'false'
  const [reviewers, setReviewers] = useState([]);
  const [reviewerChoices, setReviewerChoices] = useState({});
  const [assigning, setAssigning] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    const params = { page, limit: 50 };
    if (language)    params.language  = language;
    if (audioFilter) params.has_audio = audioFilter;
    getTranslations(params)
      .then((res) => { setTranslations(res.data.data); setMeta(res.data.meta); })
      .catch(() => setError('Failed to load translations.'))
      .finally(() => setLoading(false));
  }, [language, page, audioFilter]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    getEligibleReviewers()
      .then((res) => setReviewers(res.data.reviewers || []))
      .catch(() => setReviewers([]));
  }, []);

  const chooseReviewer = (translationId, index, reviewerId) => {
    setReviewerChoices((current) => {
      const choices = [...(current[translationId] || ['', ''])];
      choices[index] = reviewerId;
      return { ...current, [translationId]: choices };
    });
  };

  const assign = async (translation) => {
    const ids = (reviewerChoices[translation.id] || []).filter(Boolean);
    if (ids.length !== 2 || ids[0] === ids[1]) {
      setError('Choose two different reviewers.');
      return;
    }
    setAssigning(translation.id);
    setError('');
    try {
      await assignReviewers(translation.id, { reviewer_ids: ids, is_blind: true });
      setTranslations((items) => items.map((item) => item.id === translation.id
        ? { ...item, review_state: 'IN_REVIEW' }
        : item));
    } catch (err) {
      setError(err.response?.data?.error || 'Reviewer assignment failed.');
    } finally {
      setAssigning(null);
    }
  };

  return (
    <div>
      <div className="mb-6"><p className="text-xs font-bold uppercase tracking-[.2em] text-liberia-red">Collection review</p><h1 className="text-3xl font-black text-gray-950 mt-1">Translations</h1><p className="text-sm text-gray-500 mt-1">Assign independent reviewers and monitor annotation status.</p></div>
      <ErrorBanner message={error} onDismiss={() => setError('')} />
      <div className="flex flex-wrap items-center gap-3 mb-4">
        <select className="input-field w-48" value={language}
          onChange={(e) => { setLanguage(e.target.value); setPage(1); }}>
          <option value="">All languages</option>
          {langs.map((l) => <option key={l.value} value={l.value}>{l.label}</option>)}
        </select>
        <select className="input-field w-44" value={audioFilter}
          onChange={(e) => { setAudioFilter(e.target.value); setPage(1); }}>
          <option value="">Text + Audio</option>
          <option value="false">Text only</option>
          <option value="true">Audio recordings</option>
        </select>
        <button onClick={load} className="btn-secondary">Refresh</button>
        {meta && (
          <span className="text-sm text-gray-500 ml-auto">
            {meta.total === 0 ? '0 results' : `${meta.total} total · page ${meta.page} of ${meta.pages}`}
          </span>
        )}
      </div>

      {loading ? (
        <p className="text-gray-400">Loading…</p>
      ) : (
        <div className="space-y-3">
          {translations.length === 0 && <div className="card text-center py-14"><div className="mx-auto w-12 h-12 rounded-full bg-gray-100 flex items-center justify-center text-xl">✓</div><h2 className="font-black text-gray-800 mt-4">No translations awaiting administration</h2><p className="text-sm text-gray-500 mt-2 max-w-lg mx-auto">Collection may be paused while policies and language resources are being approved. Check Readiness for the exact blockers.</p><button className="btn-secondary mt-5" onClick={load}>Refresh</button></div>}
          {translations.map((t) => (
            <div key={t.id} className="card">
              <div className="grid md:grid-cols-2 gap-4">
                <div>
                  <p className="text-xs text-gray-400 mb-1">Source ({sourceLanguageLabel(t)})</p>
                  <p className="text-sm text-gray-700">{t.sample?.text}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-400 mb-1 capitalize">{t.target_language} translation</p>
                  <p className="text-sm font-medium text-gray-900">{t.translated_text}</p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-gray-500">
                <span>{t.contributor?.is_external_source ? 'Translator:' : 'By:'} <TranslatorCredit contributor={t.contributor} /></span>
                {!t.contributor?.is_external_source && <span>Region: {t.contributor?.region_of_origin}</span>}
                {t.dialect && <span>Dialect: {t.dialect}</span>}
                <span className={`badge ${t.review_state === 'APPROVED' ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>
                  {(t.review_state || 'PENDING_REVIEW').replaceAll('_', ' ')}
                </span>
                {t.quality_score != null && <span>Q: {(t.quality_score * 100).toFixed(0)}%</span>}
                {t.gold_sim_score != null && <span className="text-purple-500">Gold sim: {(t.gold_sim_score * 100).toFixed(0)}%</span>}
                {(() => {
                  const signal = t.sample?.surfaceSimilaritySignals?.find(
                    (item) => item.target_language === t.target_language
                      && item.method === 'character_3gram_jaccard'
                  );
                  return signal ? (
                    <span className="font-semibold text-gray-500"
                      title="Surface-form similarity triage signal only; this is not inter-annotator agreement">
                      Surface similarity: {(signal.score * 100).toFixed(0)}%
                    </span>
                  ) : null;
                })()}
              </div>

              {/* Audio players */}
              {(t.english_audio_path || t.audio_path) && (
                <div className="mt-3 flex flex-wrap gap-4">
                  {t.english_audio_path && (
                    <div className="text-xs">
                      <p className="text-gray-400 mb-1">English audio</p>
                      <audio controls src={resolvePicUrl(t.english_audio_path)} className="h-8 max-w-xs" />
                    </div>
                  )}
                  {t.audio_path && (
                    <div className="text-xs">
                      <p className="text-gray-400 mb-1">{t.target_language} audio</p>
                      <audio controls src={resolvePicUrl(t.audio_path)} className="h-8 max-w-xs" />
                    </div>
                  )}
                </div>
              )}
              <div className="mt-3 bg-gray-50 rounded-lg p-3">
                <p className="text-xs text-gray-500 mb-2">
                  Validation requires two assigned, structured reviews. The author cannot be selected.
                </p>
                {['PENDING_REVIEW', 'CHANGES_REQUESTED'].includes(t.review_state || 'PENDING_REVIEW') && (
                  <div className="flex flex-wrap gap-2 items-center">
                    {[0, 1].map((index) => (
                      <select key={index} className="input-field text-xs w-52"
                        value={(reviewerChoices[t.id] || [])[index] || ''}
                        onChange={(e) => chooseReviewer(t.id, index, e.target.value)}>
                        <option value="">Reviewer {index + 1}</option>
                        {reviewers.filter((reviewer) => reviewer.id !== t.contributor?.id).map((reviewer) => (
                          <option key={reviewer.id} value={reviewer.id}>
                            {reviewer.name} · {reviewer.native_language || reviewer.role}
                          </option>
                        ))}
                      </select>
                    ))}
                    <button onClick={() => assign(t)} disabled={assigning === t.id}
                      className="bg-liberia-blue hover:bg-blue-800 text-white text-xs font-semibold px-3 py-2 rounded-lg disabled:opacity-50">
                      {assigning === t.id ? 'Assigning…' : 'Assign blind reviewers'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {meta && meta.pages > 1 && (
        <div className="flex justify-center gap-2 mt-6">
          <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1}
            className="btn-secondary text-sm disabled:opacity-40">← Prev</button>
          <span className="text-sm text-gray-500 self-center">Page {page} of {meta.pages}</span>
          <button onClick={() => setPage((p) => Math.min(meta.pages, p + 1))} disabled={page === meta.pages}
            className="btn-secondary text-sm disabled:opacity-40">Next →</button>
        </div>
      )}
    </div>
  );
}

function ReviewQueueTab() {
  const [assignments, setAssignments] = useState([]);
  const [forms, setForms] = useState({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    getReviewQueue()
      .then((res) => setAssignments(res.data.assignments || []))
      .catch((err) => setError(err.response?.data?.error || 'Failed to load review queue.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const valueFor = (id) => forms[id] || {
    decision: 'APPROVE',
    adequacy: '', fluency: '', orthography: '', dialect_fit: '',
    cultural_appropriateness: '', audio_intelligibility: '', comments: '',
  };
  const setField = (id, field, value) => setForms((current) => ({
    ...current,
    [id]: { ...valueFor(id), [field]: value },
  }));

  const submit = async (assignment) => {
    const form = valueFor(assignment.id);
    const payload = { decision: form.decision, comments: form.comments };
    for (const field of ['adequacy', 'fluency', 'orthography', 'dialect_fit', 'cultural_appropriateness', 'audio_intelligibility']) {
      if (form[field] !== '') payload[field] = Number(form[field]);
    }
    setSubmitting(assignment.id);
    setError('');
    try {
      await submitReview(assignment.translation.id, payload);
      setAssignments((items) => items.filter((item) => item.id !== assignment.id));
    } catch (err) {
      setError(err.response?.data?.error || 'Review submission failed.');
    } finally {
      setSubmitting(null);
    }
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 mb-1">Blind Review Queue</h1>
      <p className="text-sm text-gray-500 mb-4">
        Contributor identity is hidden. Score the current revision independently; two matching reviews are required.
      </p>
      <ErrorBanner message={error} onDismiss={() => setError('')} />
      {loading ? <p className="text-gray-400">Loading…</p> : assignments.length === 0 ? (
        <div className="card text-sm text-gray-500">No active review assignments.</div>
      ) : (
        <div className="space-y-4">
          {assignments.map((assignment) => {
            const t = assignment.translation;
            const form = valueFor(assignment.id);
            return (
              <div key={assignment.id} className="card space-y-4">
                <div className="grid md:grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs text-gray-400 mb-1">Source ({sourceLanguageLabel(t)})</p>
                    <p className="text-sm">{t.sample?.text}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-400 mb-1 capitalize">{t.target_language} · revision {t.current_revision}</p>
                    <p className="text-sm font-medium">{t.translated_text}</p>
                    {t.dialect && <p className="text-xs text-gray-500 mt-1">Dialect: {t.dialect}</p>}
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {[
                    ['adequacy', 'Meaning / adequacy'],
                    ['fluency', 'Fluency'],
                    ['orthography', 'Orthography'],
                    ['dialect_fit', 'Dialect fit'],
                    ['cultural_appropriateness', 'Cultural appropriateness'],
                    ...(t.audio_path ? [['audio_intelligibility', 'Audio intelligibility']] : []),
                  ].map(([field, label]) => (
                    <label key={field} className="text-xs font-semibold text-gray-600">
                      {label}
                      <select value={form[field]} onChange={(e) => setField(assignment.id, field, e.target.value)}
                        className="input-field mt-1 text-sm">
                        <option value="">Choose 1–5</option>
                        {[1, 2, 3, 4, 5].map((score) => <option key={score} value={score}>{score}</option>)}
                      </select>
                    </label>
                  ))}
                </div>

                <div className="grid md:grid-cols-3 gap-3">
                  <label className="text-xs font-semibold text-gray-600">
                    Decision
                    <select value={form.decision} onChange={(e) => setField(assignment.id, 'decision', e.target.value)}
                      className="input-field mt-1 text-sm">
                      <option value="APPROVE">Approve</option>
                      <option value="REQUEST_CHANGES">Request changes</option>
                      <option value="REJECT">Reject</option>
                      <option value="ABSTAIN">Abstain</option>
                    </select>
                  </label>
                  <label className="md:col-span-2 text-xs font-semibold text-gray-600">
                    Comments
                    <textarea rows={2} value={form.comments}
                      onChange={(e) => setField(assignment.id, 'comments', e.target.value)}
                      className="input-field mt-1 text-sm resize-none"
                      placeholder="Required for changes or rejection" />
                  </label>
                </div>
                <button onClick={() => submit(assignment)} disabled={submitting === assignment.id}
                  className="bg-liberia-blue hover:bg-blue-800 text-white text-sm font-semibold px-4 py-2 rounded-lg disabled:opacity-50">
                  {submitting === assignment.id ? 'Submitting…' : 'Submit independent review'}
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Import ────────────────────────────────────────────────────────────────────

function ImportTab() {
  const [mode, setMode] = useState('json');
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState('');
  const [error, setError] = useState('');
  const [hfCount, setHfCount] = useState(50);
  const [hfSplit, setHfSplit] = useState('dev');
  const [hfDomain, setHfDomain] = useState('');
  const [sourceQueue, setSourceQueue] = useState([]);
  const [reviewingSource, setReviewingSource] = useState('');

  const loadSourceQueue = useCallback(async () => {
    try {
      const response = await api.get('/samples/admin/source-review');
      setSourceQueue(response.data.samples || []);
    } catch { /* The import tools remain usable if this optional queue cannot load. */ }
  }, []);
  useEffect(() => { loadSourceQueue(); }, [loadSourceQueue]);

  const reviewSource = async (sample, decision) => {
    setReviewingSource(sample.id); setError('');
    try {
      await api.patch(`/samples/${sample.id}/provenance`, {
        specialist_review_status: decision,
        specialist_review_notes: decision === 'APPROVED'
          ? 'Source originality, privacy, clarity, and domain classification reviewed in the admin panel.'
          : 'Source rejected during originality, privacy, clarity, or domain review.',
      });
      await loadSourceQueue();
    } catch (err) { setError(err.response?.data?.error || 'Source review failed.'); }
    finally { setReviewingSource(''); }
  };

  const handleImport = async () => {
    setError(''); setResult(null); setLoading(true); setProgress('');
    try {
      let res;
      if (mode === 'huggingface') {
        setProgress(`Fetching ${hfCount} rows from FLORES-200…`);
        res = await syncHuggingFace({ count: hfCount, split: hfSplit, domain_override: hfDomain || undefined });
        setResult({ hf: res.data });
      } else if (mode === 'csv') {
        setProgress('Importing CSV…');
        res = await api.post('/samples/bulk', text, { headers: { 'Content-Type': 'text/csv' } });
        setResult(res.data); setText('');
      } else {
        let samples;
        try { samples = JSON.parse(text); } catch { throw new Error('Invalid JSON.'); }
        if (!Array.isArray(samples)) throw new Error('JSON must be an array.');
        setProgress(`Importing ${samples.length} samples…`);
        res = await api.post('/samples/bulk', { samples });
        setResult(res.data); setText('');
      }
    } catch (err) {
      setError(err.message || err.response?.data?.error || 'Import failed.');
    } finally {
      setLoading(false);
      setProgress('');
    }
  };

  const examples = {
    json: JSON.stringify([
      { text: 'Wash your hands with soap and water.', domain: 'health', difficulty: 'easy' },
    ], null, 2),
    csv: `text,domain,difficulty\nWash your hands.,health,easy`,
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 mb-4">Bulk Import</h1>
      <div className="card mb-6">
        <div className="flex gap-2 mb-4 flex-wrap">
          {[['json','JSON'],['csv','CSV']].map(([m, lbl]) => (
            <button key={m} onClick={() => { setMode(m); setText(''); setResult(null); setError(''); }}
              className={`px-3 py-1.5 rounded text-xs font-semibold uppercase transition-colors
                ${mode === m ? 'bg-liberia-blue text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'}`}>
              {lbl}
            </button>
          ))}
        </div>

        {mode === 'huggingface' ? (
          <div className="space-y-4">
            <p className="text-sm text-gray-500">Pull from <strong>facebook/flores200</strong> on HuggingFace. Duplicates skipped.</p>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Rows (max 1000)</label>
                <input type="number" min="1" max="1000" className="input-field" value={hfCount}
                  onChange={(e) => setHfCount(Math.min(1000, Math.max(1, parseInt(e.target.value) || 50)))} />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Split</label>
                <select className="input-field" value={hfSplit} onChange={(e) => setHfSplit(e.target.value)}>
                  <option value="dev">dev (997 sentences)</option>
                  <option value="devtest">devtest (1012 sentences)</option>
                </select>
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-600 mb-1">Domain override (optional)</label>
              <select className="input-field w-48" value={hfDomain} onChange={(e) => setHfDomain(e.target.value)}>
                <option value="">Auto-map</option>
                {DOMAINS.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </div>
          </div>
        ) : (
          <>
            <p className="text-sm text-gray-500 mb-2">
              {mode === 'json'
                ? 'Paste a JSON array with text, domain, difficulty.'
                : 'Paste CSV with header: text,domain,difficulty'}
            </p>
            <button onClick={() => setText(examples[mode])} className="text-xs text-liberia-blue underline mb-2">Load example</button>
            <textarea className="input-field font-mono text-xs min-h-[160px] mb-3"
              placeholder="Paste here…" value={text} onChange={(e) => setText(e.target.value)} />
          </>
        )}

        <ErrorBanner message={error} onDismiss={() => setError('')} />

        {loading && progress && (
          <p className="text-sm text-liberia-blue mt-2 flex items-center gap-2">
            <span className="inline-block w-3 h-3 border-2 border-liberia-blue border-t-transparent rounded-full animate-spin" />
            {progress}
          </p>
        )}

        {result && !result.hf && <p className="text-sm text-green-700 mt-3">✓ Imported {result.created} samples.</p>}
        {result?.hf && (
          <p className="text-sm text-green-700 mt-3">
            ✓ {result.hf.imported} new samples from FLORES-200.
            {result.hf.skipped > 0 && ` (${result.hf.skipped} skipped)`}
          </p>
        )}

        <div className="mt-4">
          <button onClick={handleImport} disabled={loading || (mode !== 'huggingface' && !text.trim())}
            className="btn-primary">
            {loading ? 'Working…' : mode === 'huggingface' ? `Sync ${hfCount} rows` : `Import ${mode.toUpperCase()}`}
          </button>
        </div>
      </div>

      <div className="card">
        <div className="flex justify-between gap-3 mb-4"><div><h2 className="text-lg font-bold">Source review queue</h2><p className="text-sm text-gray-500">Participant-authored and imported prompts remain excluded from releases until their rights, privacy, wording, and domain are reviewed.</p></div><button className="btn-secondary" onClick={loadSourceQueue}>Refresh</button></div>
        {sourceQueue.length === 0 ? <p className="text-sm text-gray-500">No source prompts are awaiting review.</p> : <div className="space-y-3">{sourceQueue.map((sample) => <div key={sample.id} className="rounded-xl border p-4">
          <div className="flex flex-wrap gap-2 mb-2"><span className="badge bg-gray-100 text-gray-700">{sample.source_kind}</span><span className="badge bg-blue-50 text-blue-700">{sample.domain}</span><span className="badge bg-amber-50 text-amber-700">{sample.copyright_status}</span></div>
          <p className="font-medium text-gray-900">{sample.text}</p>
          <p className="text-xs text-gray-500 mt-2">{sample.source_citation || 'No source citation'} · {sample.specialist_review_status}</p>
          <div className="flex gap-2 mt-3"><button className="btn-primary" disabled={reviewingSource === sample.id} onClick={() => reviewSource(sample, 'APPROVED')}>Approve source</button><button className="btn-secondary" disabled={reviewingSource === sample.id} onClick={() => reviewSource(sample, 'REJECTED')}>Reject</button></div>
        </div>)}</div>}
      </div>
    </div>
  );
}

// ── Languages ─────────────────────────────────────────────────────────────────

function LanguagesTab() {
  const [langs, setLangs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null);
  const [newLang, setNewLang] = useState({ value: '', label: '', sort_order: '' });
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');
  const [deleteTarget, setDeleteTarget] = useState(null);

  const load = useCallback(() => {
    setLoading(true);
    getLanguages({ all: 'true' })
      .then((res) => setLangs(res.data))
      .catch(() => setError('Failed to load languages.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleCreate = async (e) => {
    e.preventDefault();
    setError('');
    setCreating(true);
    try {
      await createLanguage({
        value:      newLang.value,
        label:      newLang.label,
        sort_order: newLang.sort_order ? parseInt(newLang.sort_order, 10) : langs.length + 1,
      });
      setNewLang({ value: '', label: '', sort_order: '' });
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to create language.');
    } finally {
      setCreating(false);
    }
  };

  const handleUpdate = async (id) => {
    setError('');
    try {
      await updateLanguage(id, {
        label:      editing.label,
        is_active:  editing.is_active,
        sort_order: parseInt(editing.sort_order, 10) || 0,
      });
      setEditing(null);
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Update failed.');
    }
  };

  const handleDelete = async (lang) => {
    setError('');
    try {
      await deleteLanguage(lang.id);
      setDeleteTarget(null);
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Delete failed.');
      setDeleteTarget(null);
    }
  };

  const handleToggleActive = async (lang) => {
    try {
      await updateLanguage(lang.id, { is_active: !lang.is_active });
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Update failed.');
    }
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 mb-2">Language Management</h1>
      <p className="text-sm text-gray-500 mb-6">Add, edit, or remove languages available for translation.</p>

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      {deleteTarget && (
        <ConfirmDialog
          message={`Delete "${deleteTarget.label}"? This cannot be undone.`}
          confirmLabel="Delete"
          danger
          onConfirm={() => handleDelete(deleteTarget)}
          onCancel={() => setDeleteTarget(null)}
        />
      )}

      <div className="card mb-6">
        <h3 className="font-semibold text-sm mb-3">Add New Language</h3>
        <form onSubmit={handleCreate} className="flex flex-wrap gap-2 items-end">
          <div>
            <label className="block text-xs text-gray-500 mb-1">Value (slug)</label>
            <input className="input-field w-36" placeholder="e.g. gola" required
              value={newLang.value}
              onChange={(e) => setNewLang((n) => ({ ...n, value: e.target.value }))} />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Display Name</label>
            <input className="input-field w-36" placeholder="e.g. Gola" required
              value={newLang.label}
              onChange={(e) => setNewLang((n) => ({ ...n, label: e.target.value }))} />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Sort Order</label>
            <input type="number" className="input-field w-24" placeholder="9"
              value={newLang.sort_order}
              onChange={(e) => setNewLang((n) => ({ ...n, sort_order: e.target.value }))} />
          </div>
          <button type="submit" disabled={creating} className="btn-primary self-end">
            {creating ? 'Adding…' : '+ Add'}
          </button>
        </form>
      </div>

      <div className="card overflow-x-auto">
        {loading ? (
          <p className="text-sm text-gray-400">Loading…</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-gray-500">
                <th className="pb-2 font-medium">Value</th>
                <th className="pb-2 font-medium">Label</th>
                <th className="pb-2 font-medium">Order</th>
                <th className="pb-2 font-medium">Status</th>
                <th className="pb-2 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {langs.map((lang) => (
                <tr key={lang.id} className={`hover:bg-gray-50 ${!lang.is_active ? 'opacity-50' : ''}`}>
                  <td className="py-2.5 font-mono text-xs">{lang.value}</td>
                  <td className="py-2.5">
                    {editing?.id === lang.id ? (
                      <input className="input-field text-sm py-1 w-32"
                        value={editing.label}
                        onChange={(e) => setEditing((ed) => ({ ...ed, label: e.target.value }))} />
                    ) : lang.label}
                  </td>
                  <td className="py-2.5">
                    {editing?.id === lang.id ? (
                      <input type="number" className="input-field text-sm py-1 w-16"
                        value={editing.sort_order}
                        onChange={(e) => setEditing((ed) => ({ ...ed, sort_order: e.target.value }))} />
                    ) : lang.sort_order}
                  </td>
                  <td className="py-2.5">
                    <button onClick={() => handleToggleActive(lang)}
                      className={`badge cursor-pointer ${lang.is_active ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                      {lang.is_active ? 'Active' : 'Inactive'}
                    </button>
                  </td>
                  <td className="py-2.5">
                    <div className="flex items-center gap-2">
                      {editing?.id === lang.id ? (
                        <>
                          <button onClick={() => handleUpdate(lang.id)}
                            className="text-xs text-green-600 font-semibold hover:underline">Save</button>
                          <button onClick={() => setEditing(null)}
                            className="text-xs text-gray-400 hover:underline">Cancel</button>
                        </>
                      ) : (
                        <>
                          <button
                            onClick={() => setEditing({ id: lang.id, label: lang.label, sort_order: lang.sort_order, is_active: lang.is_active })}
                            className="text-xs text-liberia-blue font-semibold hover:underline">Edit</button>
                          <button onClick={() => setDeleteTarget(lang)}
                            className="text-xs text-red-500 font-semibold hover:underline">Delete</button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}

// ── Dataset ───────────────────────────────────────────────────────────────────

function LangViewer({ lang, label, onClose }) {
  const [rows, setRows]       = useState([]);
  const [meta, setMeta]       = useState(null);
  const [page, setPage]       = useState(1);
  const [loading, setLoading] = useState(false);

  const load = useCallback((p = 1) => {
    setLoading(true);
    getTranslations({ language: lang, page: p, limit: 25 })
      .then((r) => { setRows(r.data.data); setMeta(r.data.meta); })
      .finally(() => setLoading(false));
  }, [lang]);

  useEffect(() => { load(page); }, [load, page]);

  const DOMAIN_BADGE = {
    health: 'bg-green-100 text-green-700', legal: 'bg-purple-100 text-purple-700',
    education: 'bg-blue-100 text-blue-700', news: 'bg-yellow-100 text-yellow-700',
    conversational: 'bg-pink-100 text-pink-700', general: 'bg-gray-100 text-gray-600',
  };

  return (
    <div className="mt-6 bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100 bg-gray-50">
        <div>
          <h3 className="font-black text-gray-800 text-lg capitalize">{label} Dataset</h3>
          <p className="text-xs text-gray-500 mt-0.5">{meta?.total ?? '—'} translation records</p>
        </div>
        <div className="flex items-center gap-3">
          {/* Export buttons — browser opens with cookie auth */}
          <span className="text-xs text-gray-400 font-medium">Export:</span>
          <a href={`/api/export/csv?language=${lang}`} target="_blank" rel="noreferrer"
            className="text-xs font-semibold text-liberia-blue hover:underline">CSV</a>
          <a href={`/api/export/json?language=${lang}`} target="_blank" rel="noreferrer"
            className="text-xs font-semibold text-liberia-blue hover:underline">JSON</a>
          <a href={`/api/export/huggingface?language=${lang}`} target="_blank" rel="noreferrer"
            className="text-xs font-semibold text-liberia-blue hover:underline">JSONL</a>
          <a href={`/api/export/csv?language=${lang}&validated=true`} target="_blank" rel="noreferrer"
            className="text-xs font-semibold text-green-700 hover:underline">Validated CSV</a>
          <button onClick={onClose}
            className="ml-2 text-gray-400 hover:text-gray-700 text-xl leading-none font-bold">×</button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-x-auto">
        {loading ? (
          <p className="text-sm text-gray-400 p-5">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-gray-400 p-5">No translations found for {label} yet.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-gray-500 text-xs">
                <th className="pb-2 font-medium px-4 py-3">Source</th>
                <th className="pb-2 font-medium px-4">Translation</th>
                <th className="pb-2 font-medium px-4">Contributor</th>
                <th className="pb-2 font-medium px-4">Domain</th>
                <th className="pb-2 font-medium px-4">Quality</th>
                <th className="pb-2 font-medium px-4">Status</th>
                <th className="pb-2 font-medium px-4">Audio</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((t) => (
                <tr key={t.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-gray-600 max-w-xs">
                    <p className="line-clamp-2 text-xs">{t.sample?.text}</p>
                    <span className="text-xs text-gray-400">{sourceLanguageLabel(t)} → {capitalise(t.target_language)} · {t.sample?.difficulty}</span>
                  </td>
                  <td className="px-4 py-3 font-medium text-gray-800 max-w-xs">
                    <p className="line-clamp-2">{t.translated_text}</p>
                    {t.dialect && <span className="text-xs text-gray-400">{t.dialect}</span>}
                  </td>
                  <td className="px-4 py-3 text-xs text-gray-500">
                    <p className="font-medium text-gray-700"><TranslatorCredit contributor={t.contributor} compact /></p>
                    {!t.contributor?.is_external_source && <p>{t.contributor?.region_of_origin}</p>}
                    {t.contributor?.is_l1_speaker && <span className="text-liberia-red font-semibold">L1</span>}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${DOMAIN_BADGE[t.sample?.domain] || 'bg-gray-100 text-gray-600'}`}>
                      {t.sample?.domain}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs font-bold text-gray-700">
                    {t.quality_score != null ? `${(t.quality_score * 100).toFixed(0)}%` : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${t.is_validated ? 'bg-green-100 text-green-700' : 'bg-yellow-100 text-yellow-700'}`}>
                      {t.is_validated ? '✓ Validated' : 'Pending'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs">
                    {t.audio_path ? <span className="text-liberia-red font-bold">🎙 Yes</span> : <span className="text-gray-300">—</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Pagination */}
      {meta && meta.pages > 1 && (
        <div className="flex items-center justify-between px-5 py-3 border-t border-gray-100 text-sm text-gray-500">
          <span>{meta.total} records · page {page} of {meta.pages}</span>
          <div className="flex gap-2">
            <button disabled={page === 1} onClick={() => setPage(p => p - 1)}
              className="btn-secondary text-xs px-3 py-1 disabled:opacity-40">← Prev</button>
            <button disabled={page === meta.pages} onClick={() => setPage(p => p + 1)}
              className="btn-secondary text-xs px-3 py-1 disabled:opacity-40">Next →</button>
          </div>
        </div>
      )}
    </div>
  );
}

function DatasetTab() {
  const apiLangs = useLanguages();
  const langs = apiLangs.length > 0 ? apiLangs : FALLBACK_LANGUAGES;
  const [publications, setPublications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [acting, setActing] = useState(null);
  const [error, setError] = useState('');
  const [confirmAction, setConfirmAction] = useState(null); // { lang, action: 'publish'|'unpublish'|'delete' }
  const [selectedLang, setSelectedLang] = useState(null); // { value, label }

  const load = useCallback(() => {
    setLoading(true);
    listPublished()
      .then((res) => setPublications(res.data))
      .catch(() => setError('Failed to load publications.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const pubMap = Object.fromEntries(publications.map((p) => [p.language, p]));

  const handleConfirmedAction = async () => {
    const { lang, action } = confirmAction;
    setConfirmAction(null);
    setActing(lang);
    setError('');
    try {
      if (action === 'publish')   await publishLanguage(lang);
      else if (action === 'delete') await deletePublication(lang);
      else await unpublishLanguage(lang);
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Action failed.');
    } finally {
      setActing(null);
    }
  };

  return (
    <div>
      <h1 className="text-2xl font-bold text-gray-900 mb-2">Dataset Publications</h1>
      <p className="text-sm text-gray-500 mb-6">Publish a language to make validated translations downloadable via API key.</p>

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      {confirmAction && (
        <ConfirmDialog
          message={
            confirmAction.action === 'delete'
              ? `Permanently delete the ${confirmAction.lang} publication record? This cannot be undone.`
              : confirmAction.action === 'unpublish'
              ? `Unpublish the ${confirmAction.lang} dataset? It will no longer be downloadable.`
              : `Publish the ${confirmAction.lang} dataset?`
          }
          confirmLabel={confirmAction.action === 'delete' ? 'Delete' : confirmAction.action === 'unpublish' ? 'Unpublish' : 'Publish'}
          danger={confirmAction.action === 'unpublish' || confirmAction.action === 'delete'}
          onConfirm={handleConfirmedAction}
          onCancel={() => setConfirmAction(null)}
        />
      )}

      <div className="card overflow-x-auto">
        {loading ? <p className="text-sm text-gray-400">Loading…</p> : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-gray-500">
                <th className="pb-2 font-medium">Language</th>
                <th className="pb-2 font-medium">Status</th>
                <th className="pb-2 font-medium">Records</th>
                <th className="pb-2 font-medium">Published</th>
                <th className="pb-2 font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {langs.map((l) => {
                const pub = pubMap[l.value];
                const isSelected = selectedLang?.value === l.value;
                return (
                  <tr key={l.value}
                    className={`cursor-pointer transition-colors ${isSelected ? 'bg-liberia-red/5 border-l-2 border-liberia-red' : 'hover:bg-gray-50'}`}
                    onClick={() => setSelectedLang(isSelected ? null : { value: l.value, label: l.label })}>
                    <td className="py-3 font-medium pl-2">
                      <span className="flex items-center gap-1.5">
                        {isSelected ? '▾' : '▸'} {l.label}
                      </span>
                    </td>
                    <td className="py-3">
                      <span className={`badge ${pub ? 'bg-green-100 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
                        {pub ? 'Published' : 'Unpublished'}
                      </span>
                    </td>
                    <td className="py-3">{pub?.record_count ?? '—'}</td>
                    <td className="py-3 text-gray-400">{pub ? new Date(pub.published_at).toLocaleDateString() : '—'}</td>
                    <td className="py-3 flex items-center gap-3" onClick={(e) => e.stopPropagation()}>
                      {pub ? (
                        <>
                          <button onClick={() => setConfirmAction({ lang: l.value, action: 'unpublish' })}
                            disabled={acting === l.value}
                            className="text-xs text-amber-600 font-semibold hover:underline disabled:opacity-50">
                            {acting === l.value ? '…' : 'Unpublish'}
                          </button>
                          <button onClick={() => setConfirmAction({ lang: l.value, action: 'delete' })}
                            disabled={acting === l.value}
                            className="text-xs text-red-500 font-semibold hover:underline disabled:opacity-50">
                            Delete Record
                          </button>
                        </>
                      ) : (
                        <button onClick={() => setConfirmAction({ lang: l.value, action: 'publish' })}
                          disabled={acting === l.value}
                          className="text-xs text-liberia-blue font-semibold hover:underline disabled:opacity-50">
                          {acting === l.value ? '…' : 'Publish'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Inline dataset viewer — appears when a language row is clicked */}
      {selectedLang && (
        <LangViewer
          key={selectedLang.value}
          lang={selectedLang.value}
          label={selectedLang.label}
          onClose={() => setSelectedLang(null)}
        />
      )}
    </div>
  );
}

// ── Researchers ───────────────────────────────────────────────────────────────

function resolvePicUrl(url) {
  if (!url) return null;
  return url.startsWith('uploads/') ? `/${url}` : url;
}

function ResearchersTab() {
  const [researchers, setResearchers] = useState([]);
  const [loading, setLoading]         = useState(false);
  const [error, setError]             = useState('');
  const [editing, setEditing]         = useState(null);
  const [saving, setSaving]           = useState(false);
  const [form, setForm]               = useState({});
  const [photoFile, setPhotoFile]     = useState(null);
  const [photoPreview, setPhotoPreview] = useState(null);

  const load = () => {
    setLoading(true);
    setError('');
    listUsers(1, 100, { role: 'RESEARCHER' })
      .then((res) => setResearchers(res.data.data))
      .catch(() => setError('Failed to load researchers.'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const openEdit = (r) => {
    setEditing(r);
    setPhotoFile(null);
    setPhotoPreview(null);
    setForm({
      affiliation:            r.affiliation            || '',
      orcid_id:               r.orcid_id               || '',
      linkedin_url:           r.linkedin_url           || '',
      researcher_bio:         r.researcher_bio         || '',
      is_featured_researcher: r.is_featured_researcher ?? false,
    });
  };

  const handlePhotoChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoFile(file);
    const reader = new FileReader();
    reader.onload = (ev) => setPhotoPreview(ev.target.result);
    reader.readAsDataURL(file);
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      let payload;
      if (photoFile) {
        payload = new FormData();
        Object.entries(form).forEach(([k, v]) => payload.append(k, v));
        payload.append('photo', photoFile);
      } else {
        payload = form;
      }
      await updateResearcherProfile(editing.id, payload);
      setEditing(null);
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to save.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <h1 className="text-2xl font-bold text-gray-900">Researchers</h1>
        <span className="text-sm text-gray-400">{researchers.length} researchers</span>
      </div>
      <p className="text-sm text-gray-500 mb-6">
        Manage researcher profiles shown on the public landing page. Grant the Researcher role
        to a user from the Contributors tab, then edit their profile here.
      </p>

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      {/* Edit panel */}
      {editing && (
        <div className="fixed inset-0 z-50 flex" onClick={() => setEditing(null)}>
          <div className="flex-1 bg-black/30" />
          <div className="w-full max-w-md bg-white shadow-2xl overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-gray-900">Edit Researcher Profile</h2>
              <button onClick={() => setEditing(null)} className="text-gray-400 hover:text-gray-600 text-2xl leading-none">×</button>
            </div>
            <p className="text-sm text-gray-500 mb-4">{editing.name} · {editing.email}</p>

            <div className="space-y-4">
              {/* Photo upload */}
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-2">Photo</label>
                <div className="flex items-center gap-4">
                  <div className="w-16 h-16 rounded-full overflow-hidden bg-liberia-blue flex items-center justify-center flex-shrink-0 border-2 border-gray-200">
                    {photoPreview || editing?.photo_url ? (
                      <img
                        src={photoPreview || resolvePicUrl(editing.photo_url)}
                        alt="Preview"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-white text-2xl font-bold select-none">
                        {editing?.name?.charAt(0).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <div>
                    <input
                      type="file"
                      id="researcher-photo-upload"
                      accept="image/jpeg,image/png,image/gif,image/webp"
                      className="hidden"
                      onChange={handlePhotoChange}
                    />
                    <label htmlFor="researcher-photo-upload"
                      className="btn-secondary text-xs cursor-pointer inline-block">
                      Choose Photo
                    </label>
                    {photoPreview && (
                      <button type="button"
                        onClick={() => { setPhotoFile(null); setPhotoPreview(null); }}
                        className="ml-2 text-xs text-gray-400 hover:text-liberia-red transition-colors">
                        Remove
                      </button>
                    )}
                    <p className="text-xs text-gray-400 mt-1">JPEG, PNG, GIF or WebP — max 5 MB</p>
                  </div>
                </div>
              </div>

              {[
                { key: 'affiliation',  label: 'Affiliation',  placeholder: 'University of Liberia' },
                { key: 'orcid_id',     label: 'ORCID ID',     placeholder: '0000-0001-2345-6789' },
                { key: 'linkedin_url', label: 'LinkedIn URL', placeholder: 'https://linkedin.com/in/…' },
              ].map(({ key, label, placeholder }) => (
                <div key={key}>
                  <label className="block text-xs font-semibold text-gray-600 mb-1">{label}</label>
                  <input
                    type="text"
                    className="input-field w-full"
                    placeholder={placeholder}
                    value={form[key]}
                    onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                  />
                </div>
              ))}
              <div>
                <label className="block text-xs font-semibold text-gray-600 mb-1">Bio</label>
                <textarea
                  rows={4}
                  className="input-field w-full resize-none"
                  placeholder="Brief research bio…"
                  value={form.researcher_bio}
                  onChange={(e) => setForm((f) => ({ ...f, researcher_bio: e.target.value }))}
                />
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.is_featured_researcher}
                  onChange={(e) => setForm((f) => ({ ...f, is_featured_researcher: e.target.checked }))}
                  className="w-4 h-4 accent-liberia-red"
                />
                <span className="text-sm text-gray-700">Show on landing page</span>
              </label>
            </div>

            <div className="flex gap-2 mt-6">
              <button onClick={handleSave} disabled={saving}
                className="btn-primary flex-1 disabled:opacity-50">
                {saving ? 'Saving…' : 'Save Profile'}
              </button>
              <button onClick={() => setEditing(null)} className="btn-secondary">Cancel</button>
            </div>
          </div>
        </div>
      )}

      {loading ? (
        <p className="text-sm text-gray-400">Loading…</p>
      ) : researchers.length === 0 ? (
        <div className="card text-center py-12 text-sm text-gray-400">
          <p className="mb-2">No researchers yet.</p>
          <p>Go to <strong>Contributors</strong>, find a user, and change their role to <strong>Researcher</strong>.</p>
        </div>
      ) : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {researchers.map((r) => (
            <div key={r.id} className="card flex flex-col items-center text-center gap-2">
              {r.photo_url ? (
                <img src={resolvePicUrl(r.photo_url)} alt={r.name}
                  className="w-16 h-16 rounded-full object-cover border border-gray-100" />
              ) : (
                <div className="w-16 h-16 rounded-full bg-liberia-blue flex items-center justify-center text-white text-2xl font-black">
                  {r.name.charAt(0).toUpperCase()}
                </div>
              )}
              <div>
                <p className="font-semibold text-gray-900">{r.name}</p>
                <p className="text-xs text-gray-400">{r.email}</p>
                {r.affiliation && <p className="text-xs text-gray-500 mt-0.5">{r.affiliation}</p>}
                {r.orcid_id && <p className="text-xs font-mono text-gray-400 mt-0.5">{r.orcid_id}</p>}
              </div>
              <div className="flex gap-2 mt-auto">
                {r.is_featured_researcher && (
                  <span className="badge bg-green-100 text-green-700 text-xs">Featured</span>
                )}
                <span className={`badge text-xs ${r.is_active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}>
                  {r.is_active ? 'Active' : 'Inactive'}
                </span>
              </div>
              <button onClick={() => openEdit(r)}
                className="btn-secondary text-xs w-full mt-1">
                Edit Profile
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Contributors ──────────────────────────────────────────────────────────────

function ContributorsTab() {
  const { user: currentUser } = useAuth();
  const isSuperAdmin = currentUser?.role === 'SUPER_ADMIN';

  const [subTab, setSubTab] = useState('users');

  // Users state
  const [users, setUsers]             = useState([]);
  const [meta, setMeta]               = useState(null);
  const [page, setPage]               = useState(1);
  const [search, setSearch]           = useState('');
  const [roleFilter, setRoleFilter]   = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [error, setError]             = useState('');
  const [actionLoading, setActionLoading] = useState(null);
  const [deleteTarget, setDeleteTarget]   = useState(null);
  const [detailUser, setDetailUser]       = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Add User modal state
  const [addUserOpen, setAddUserOpen]       = useState(false);
  const [addUserForm, setAddUserForm]       = useState({ name: '', email: '', role: 'CONTRIBUTOR' });
  const [addUserLoading, setAddUserLoading] = useState(false);
  const [addUserError, setAddUserError]     = useState('');
  const [addUserSuccess, setAddUserSuccess] = useState('');

  // Audit log state
  const [auditLogs, setAuditLogs]   = useState([]);
  const [auditMeta, setAuditMeta]   = useState(null);
  const [auditPage, setAuditPage]   = useState(1);
  const [loadingAudit, setLoadingAudit] = useState(false);

  const ROLES = ['SUPER_ADMIN', 'ADMIN', 'MODERATOR', 'ANALYST', 'RESEARCHER', 'CONTRIBUTOR'];
  const ROLE_LABELS = { SUPER_ADMIN: 'Super Admin', ADMIN: 'Admin', MODERATOR: 'Moderator', ANALYST: 'Analyst', RESEARCHER: 'Researcher', CONTRIBUTOR: 'Contributor' };
  const ROLE_STYLES = { SUPER_ADMIN: 'bg-purple-100 text-purple-700', ADMIN: 'bg-blue-100 text-blue-700', MODERATOR: 'bg-orange-100 text-orange-700', ANALYST: 'bg-teal-100 text-teal-700', RESEARCHER: 'bg-indigo-100 text-indigo-700', CONTRIBUTOR: 'bg-gray-100 text-gray-500' };
  const ACTION_LABELS = { user_created: 'Created', user_updated: 'Updated', role_changed: 'Role changed', user_deactivated: 'Deactivated', user_activated: 'Activated', user_deleted: 'Deleted' };

  const loadUsers = useCallback(() => {
    setLoadingUsers(true);
    setError('');
    const filters = {};
    if (roleFilter) filters.role = roleFilter;
    if (statusFilter !== '') filters.is_active = statusFilter;
    if (search) filters.search = search;
    listUsers(page, 20, filters)
      .then((res) => { setUsers(res.data.data); setMeta(res.data.meta); })
      .catch(() => setError('Failed to load users.'))
      .finally(() => setLoadingUsers(false));
  }, [page, search, roleFilter, statusFilter]);

  useEffect(() => { if (subTab === 'users') loadUsers(); }, [loadUsers, subTab]);

  const loadAuditLogs = useCallback(() => {
    setLoadingAudit(true);
    listAuditLogs(auditPage, 20)
      .then((res) => { setAuditLogs(res.data.data); setAuditMeta(res.data.meta); })
      .catch(() => {})
      .finally(() => setLoadingAudit(false));
  }, [auditPage]);

  useEffect(() => { if (subTab === 'audit') loadAuditLogs(); }, [loadAuditLogs, subTab]);

  const handleRoleChange = async (userId, newRole) => {
    setActionLoading(userId + '_role');
    try {
      await updateUserRole(userId, newRole);
      loadUsers();
      if (detailUser?.id === userId) setDetailUser((u) => ({ ...u, role: newRole }));
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update role.');
    } finally { setActionLoading(null); }
  };

  const handleToggleActive = async (u) => {
    setActionLoading(u.id + '_status');
    try {
      u.is_active ? await deactivateUser(u.id) : await activateUser(u.id);
      loadUsers();
      if (detailUser?.id === u.id) setDetailUser((d) => ({ ...d, is_active: !d.is_active }));
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to update status.');
    } finally { setActionLoading(null); }
  };

  const handleDelete = async () => {
    const id = deleteTarget.id;
    setActionLoading(id + '_del');
    try {
      await deleteUser(id, true);
      setDeleteTarget(null);
      if (detailUser?.id === id) setDetailUser(null);
      loadUsers();
    } catch (err) {
      setError(err.response?.data?.error || 'Failed to delete user.');
      setDeleteTarget(null);
    } finally { setActionLoading(null); }
  };

  const openDetail = (u) => {
    setDetailUser(u);
    setLoadingDetail(true);
    getUserDetail(u.id)
      .then((res) => setDetailUser(res.data))
      .catch(() => {})
      .finally(() => setLoadingDetail(false));
  };

  const handleAddUser = async (e) => {
    e.preventDefault();
    setAddUserLoading(true);
    setAddUserError('');
    try {
      const res = await createUser(addUserForm);
      setAddUserSuccess(res.data.message || `Invitation sent to ${addUserForm.email}.`);
      setAddUserForm({ name: '', email: '', role: 'CONTRIBUTOR' });
      loadUsers();
      setTimeout(() => { setAddUserOpen(false); setAddUserSuccess(''); }, 3000);
    } catch (err) {
      setAddUserError(err.response?.data?.error || 'Failed to create user.');
    } finally {
      setAddUserLoading(false);
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-2">
        <h1 className="text-2xl font-bold text-gray-900">User Management</h1>
        <div className="flex items-center gap-3">
          {meta && <span className="text-sm text-gray-400">{meta.total} users total</span>}
          <button onClick={() => { setAddUserOpen(true); setAddUserError(''); setAddUserSuccess(''); }}
            className="bg-liberia-red hover:bg-red-700 text-white text-sm font-semibold px-4 py-1.5 rounded-lg transition-colors">
            + Add User
          </button>
        </div>
      </div>
      <p className="text-sm text-gray-500 mb-5">Manage roles, account status, and access for all users.</p>

      <div className="flex gap-1 mb-6 border-b border-gray-200">
        {[['users', 'Users'], ['audit', 'Audit Log']].map(([key, label]) => (
          <button key={key} onClick={() => setSubTab(key)}
            className={`px-4 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${subTab === key ? 'border-liberia-red text-liberia-red' : 'border-transparent text-gray-500 hover:text-gray-700'}`}>
            {label}
          </button>
        ))}
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      {/* ── Users ── */}
      {subTab === 'users' && (
        <>
          {deleteTarget && (
            <ConfirmDialog
              message={`Permanently delete "${deleteTarget.name}"? This removes all their data and cannot be undone.`}
              confirmLabel="Delete User" danger
              onConfirm={handleDelete} onCancel={() => setDeleteTarget(null)}
            />
          )}

          <div className="card mb-4 flex flex-wrap gap-3">
            <input type="text" className="input-field flex-1 min-w-48" placeholder="Search by name or email…"
              value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
            <select className="input-field" value={roleFilter} onChange={(e) => { setRoleFilter(e.target.value); setPage(1); }}>
              <option value="">All roles</option>
              {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </select>
            <select className="input-field" value={statusFilter} onChange={(e) => { setStatusFilter(e.target.value); setPage(1); }}>
              <option value="">All status</option>
              <option value="true">Active</option>
              <option value="false">Inactive</option>
            </select>
          </div>

          <div className="card overflow-x-auto">
            {loadingUsers ? <p className="text-sm text-gray-400">Loading…</p>
            : users.length === 0 ? <p className="text-sm text-gray-400">No users found.</p>
            : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-gray-500">
                    <th className="pb-2 font-medium">Name</th>
                    <th className="pb-2 font-medium">Email</th>
                    <th className="pb-2 font-medium">Role</th>
                    <th className="pb-2 font-medium">Status</th>
                    <th className="pb-2 font-medium">Translations</th>
                    <th className="pb-2 font-medium">Joined</th>
                    <th className="pb-2 font-medium">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {users.map((u) => (
                    <tr key={u.id} className="hover:bg-gray-50">
                      <td className="py-3">
                        <button onClick={() => openDetail(u)} className="font-medium text-gray-900 hover:text-liberia-red hover:underline text-left">
                          {u.name}
                        </button>
                      </td>
                      <td className="py-3 text-xs text-gray-500">{u.email}</td>
                      <td className="py-3">
                        {isSuperAdmin && u.id !== currentUser?.id ? (
                          <select value={u.role} disabled={actionLoading === u.id + '_role'}
                            onChange={(e) => handleRoleChange(u.id, e.target.value)}
                            className={`text-xs font-semibold px-2 py-1 rounded-full border border-transparent cursor-pointer focus:outline-none focus:ring-2 focus:ring-liberia-red ${ROLE_STYLES[u.role]}`}>
                            {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                          </select>
                        ) : (
                          <span className={`badge ${ROLE_STYLES[u.role]}`}>{ROLE_LABELS[u.role]}</span>
                        )}
                      </td>
                      <td className="py-3">
                        {u.id !== currentUser?.id ? (
                          <button onClick={() => handleToggleActive(u)} disabled={actionLoading === u.id + '_status'}
                            className={`badge cursor-pointer hover:opacity-75 disabled:opacity-50 ${u.is_active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}>
                            {actionLoading === u.id + '_status' ? '…' : u.is_active ? 'Active' : 'Inactive'}
                          </button>
                        ) : (
                          <span className="badge bg-green-100 text-green-700">Active</span>
                        )}
                      </td>
                      <td className="py-3">{u._count?.translations ?? '—'}</td>
                      <td className="py-3 text-xs text-gray-400">{new Date(u.created_at).toLocaleDateString()}</td>
                      <td className="py-3">
                        {u.id === currentUser?.id ? (
                          <span className="text-xs text-gray-300">You</span>
                        ) : (
                          <button onClick={() => setDeleteTarget(u)} disabled={!!actionLoading}
                            className="text-xs text-red-500 font-semibold hover:underline disabled:opacity-50">
                            {actionLoading === u.id + '_del' ? '…' : 'Delete'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {meta && meta.pages > 1 && (
            <div className="flex justify-center gap-2 mt-6">
              <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="btn-secondary text-sm disabled:opacity-40">← Prev</button>
              <span className="text-sm text-gray-500 self-center">Page {page} of {meta.pages}</span>
              <button onClick={() => setPage((p) => Math.min(meta.pages, p + 1))} disabled={page === meta.pages} className="btn-secondary text-sm disabled:opacity-40">Next →</button>
            </div>
          )}

          {/* User detail slide-over */}
          {detailUser && (
            <div className="fixed inset-0 z-50 flex" onClick={() => setDetailUser(null)}>
              <div className="flex-1 bg-black/30" />
              <div className="w-full max-w-md bg-white shadow-2xl overflow-y-auto p-6" onClick={(e) => e.stopPropagation()}>
                <div className="flex items-center justify-between mb-5">
                  <h2 className="text-lg font-bold text-gray-900">User Detail</h2>
                  <button onClick={() => setDetailUser(null)} className="text-gray-400 hover:text-gray-600 text-2xl leading-none">×</button>
                </div>
                {loadingDetail ? <p className="text-sm text-gray-400">Loading…</p> : (
                  <>
                    <dl className="space-y-3 text-sm mb-6">
                      {[
                        ['Name', detailUser.name],
                        ['Email', detailUser.email],
                        ['Native language', detailUser.native_language || '—'],
                        ['Region', detailUser.region_of_origin || '—'],
                        ['Age group', detailUser.age_group || '—'],
                        ['Translations', detailUser._count?.translations ?? '—'],
                        ['Reputation', detailUser.reputation_score != null ? `${(+detailUser.reputation_score).toFixed(2)} / 5.0` : '—'],
                        ['Email verified', detailUser.email_verified ? 'Yes' : 'No'],
                        ['Joined', new Date(detailUser.created_at).toLocaleDateString()],
                      ].map(([label, val]) => (
                        <div key={label} className="flex justify-between gap-4">
                          <dt className="text-gray-500">{label}</dt>
                          <dd className="font-medium text-gray-800 text-right">{val}</dd>
                        </div>
                      ))}
                      <div className="flex justify-between items-center gap-4">
                        <dt className="text-gray-500">Role</dt>
                        <dd><span className={`badge ${ROLE_STYLES[detailUser.role]}`}>{ROLE_LABELS[detailUser.role]}</span></dd>
                      </div>
                      <div className="flex justify-between items-center gap-4">
                        <dt className="text-gray-500">Status</dt>
                        <dd><span className={`badge ${detailUser.is_active ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-600'}`}>{detailUser.is_active ? 'Active' : 'Inactive'}</span></dd>
                      </div>
                    </dl>
                    {detailUser.auditHistory?.length > 0 && (
                      <>
                        <h3 className="text-sm font-semibold text-gray-700 mb-3 border-t pt-4">Recent Activity</h3>
                        <ul className="space-y-2">
                          {detailUser.auditHistory.map((log, i) => (
                            <li key={i} className="flex justify-between text-xs">
                              <span className="font-medium text-gray-700">{ACTION_LABELS[log.action] || log.action}</span>
                              <span className="text-gray-400">{new Date(log.created_at).toLocaleDateString()}</span>
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* ── Audit log ── */}
      {subTab === 'audit' && (
        <div className="card overflow-x-auto">
          {loadingAudit ? <p className="text-sm text-gray-400">Loading…</p>
          : auditLogs.length === 0 ? <p className="text-sm text-gray-400">No audit logs found.</p>
          : (
            <>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-gray-500">
                    <th className="pb-2 font-medium">When</th>
                    <th className="pb-2 font-medium">Actor</th>
                    <th className="pb-2 font-medium">Action</th>
                    <th className="pb-2 font-medium">Target ID</th>
                    <th className="pb-2 font-medium">Changes</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-gray-50">
                      <td className="py-3 text-xs text-gray-400 whitespace-nowrap">{new Date(log.created_at).toLocaleString()}</td>
                      <td className="py-3 font-medium">{log.actor?.name || '—'}</td>
                      <td className="py-3"><span className="badge bg-gray-100 text-gray-600">{ACTION_LABELS[log.action] || log.action}</span></td>
                      <td className="py-3 text-xs text-gray-400 font-mono">{log.target_id ? log.target_id.slice(0, 8) + '…' : '—'}</td>
                      <td className="py-3 text-xs text-gray-400 max-w-xs truncate">{log.changes ? JSON.stringify(log.changes) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {auditMeta && auditMeta.pages > 1 && (
                <div className="flex justify-center gap-2 mt-4">
                  <button onClick={() => setAuditPage((p) => Math.max(1, p - 1))} disabled={auditPage === 1} className="btn-secondary text-sm disabled:opacity-40">← Prev</button>
                  <span className="text-sm text-gray-500 self-center">Page {auditPage} of {auditMeta.pages}</span>
                  <button onClick={() => setAuditPage((p) => Math.min(auditMeta.pages, p + 1))} disabled={auditPage === auditMeta.pages} className="btn-secondary text-sm disabled:opacity-40">Next →</button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* ── Add User Modal ── */}
      {addUserOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center" onClick={() => setAddUserOpen(false)}>
          <div className="absolute inset-0 bg-black/40" />
          <div className="relative bg-white rounded-xl shadow-2xl w-full max-w-md mx-4 p-6" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-5">
              <h2 className="text-lg font-bold text-gray-900">Add User</h2>
              <button onClick={() => setAddUserOpen(false)} className="text-gray-400 hover:text-gray-600 text-2xl leading-none">×</button>
            </div>

            {addUserSuccess ? (
              <div className="text-center py-6">
                <div className="w-14 h-14 bg-green-100 rounded-full flex items-center justify-center mx-auto mb-4">
                  <svg className="w-7 h-7 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <p className="text-sm font-semibold text-gray-700">{addUserSuccess}</p>
              </div>
            ) : (
              <form onSubmit={handleAddUser} className="space-y-4">
                {addUserError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">{addUserError}</div>
                )}
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Full Name <span className="text-red-500">*</span></label>
                  <input type="text" required className="input-field w-full"
                    placeholder="e.g. Josephine Kollie"
                    value={addUserForm.name}
                    onChange={(e) => setAddUserForm((f) => ({ ...f, name: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Email Address <span className="text-red-500">*</span></label>
                  <input type="email" required className="input-field w-full"
                    placeholder="e.g. josephine@example.com"
                    value={addUserForm.email}
                    onChange={(e) => setAddUserForm((f) => ({ ...f, email: e.target.value }))} />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">Role</label>
                  <select className="input-field w-full"
                    value={addUserForm.role}
                    onChange={(e) => setAddUserForm((f) => ({ ...f, role: e.target.value }))}>
                    {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                  </select>
                </div>
                <p className="text-xs text-gray-400">An invitation email will be sent with a link to set their password.</p>
                <div className="flex gap-3 pt-1">
                  <button type="submit" disabled={addUserLoading}
                    className="flex-1 bg-liberia-red hover:bg-red-700 text-white font-semibold py-2 px-4 rounded-lg transition-colors disabled:opacity-50">
                    {addUserLoading ? 'Sending…' : 'Send Invitation'}
                  </button>
                  <button type="button" onClick={() => setAddUserOpen(false)} className="btn-secondary flex-1">
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── Stats ─────────────────────────────────────────────────────────────────────

function StatCard({ label, value, sub, accent }) {
  return (
    <div className={`rounded-xl p-5 ${accent ? 'bg-liberia-red text-white' : 'bg-white border border-gray-100 shadow-sm'}`}>
      <p className={`text-4xl font-black ${accent ? 'text-white' : 'text-liberia-red'}`}>{value}</p>
      <p className={`text-sm font-semibold mt-1 ${accent ? 'text-red-100' : 'text-gray-700'}`}>{label}</p>
      {sub && <p className={`text-xs mt-0.5 ${accent ? 'text-red-200' : 'text-gray-400'}`}>{sub}</p>}
    </div>
  );
}

function HBar({ label, value, max, secondValue, secondLabel }) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  const pct2 = max > 0 && secondValue ? Math.round((secondValue / max) * 100) : 0;
  return (
    <div className="flex items-center gap-3 py-1.5">
      <span className="text-sm font-medium text-gray-700 w-28 flex-shrink-0 text-right">{label}</span>
      <div className="flex-1 h-5 bg-gray-100 rounded-full overflow-hidden flex">
        {secondValue != null && (
          <div className="h-full bg-liberia-red/20 transition-all" style={{ width: `${pct2}%` }} title={`${secondLabel}: ${secondValue}`} />
        )}
        <div className="h-full bg-liberia-red transition-all" style={{ width: `${pct}%` }} title={`${value}`} />
      </div>
      <span className="text-sm font-bold text-gray-800 w-8 text-right">{value}</span>
    </div>
  );
}

function StatsTab() {
  const apiLangs = useLanguages();
  const langs = apiLangs.length > 0 ? apiLangs : FALLBACK_LANGUAGES;
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    getStats()
      .then((res) => setStats(res.data))
      .catch(() => setError('Failed to load stats.'))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const maxLangTotal = stats
    ? Math.max(...langs.map((l) => stats.per_language?.[l.value]?.total || 0), 1)
    : 1;
  const maxDomain = stats
    ? Math.max(...(stats.domain_breakdown?.map((d) => d.sample_count) || [1]), 1)
    : 1;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-black text-gray-900">Platform Stats</h1>
          <p className="text-sm text-gray-500 mt-0.5">Live snapshot of dataset collection progress.</p>
        </div>
        <button onClick={load} disabled={loading}
          className="flex items-center gap-1.5 border border-gray-200 hover:bg-gray-50 text-gray-600 text-sm font-medium px-3 py-1.5 rounded-lg transition-colors disabled:opacity-50">
          <span className={loading ? 'animate-spin' : ''}>↻</span>
          {loading ? 'Refreshing…' : 'Refresh'}
        </button>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />
      {!stats && !error && <p className="text-gray-400 text-sm">Loading…</p>}

      {stats && (
        <>
          {/* KPI row */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <StatCard accent label="Total Translations" value={stats.total_translations.toLocaleString()}
              sub={`${stats.total_validated} validated`} />
            <StatCard label="Source Sentences" value={stats.total_samples.toLocaleString()}
              sub="English corpus size" />
            <StatCard label="Contributors" value={stats.total_contributors.toLocaleString()}
              sub="Active accounts" />
            <StatCard label="Avg Quality" value={stats.average_quality_score
              ? `${(stats.average_quality_score * 100).toFixed(0)}%` : '—'}
              sub={`${stats.validation_rate}% validation rate`} />
          </div>

          {/* Audio vs Text */}
          <div className="bg-white border border-gray-100 shadow-sm rounded-xl p-5">
            <h3 className="font-black text-gray-800 mb-1">Text vs Audio Submissions</h3>
            <p className="text-xs text-gray-400 mb-4">Contributors can optionally record spoken translations alongside text.</p>
            <div className="grid grid-cols-2 gap-6">
              <div className="text-center p-4 bg-liberia-red/5 rounded-xl border border-liberia-red/20">
                <p className="text-3xl font-black text-liberia-red">{stats.text_only?.toLocaleString() ?? 0}</p>
                <p className="text-sm font-semibold text-gray-700 mt-1">Text Only</p>
              </div>
              <div className="text-center p-4 bg-liberia-red/5 rounded-xl border border-liberia-red/20">
                <p className="text-3xl font-black text-liberia-red">{stats.audio_recordings?.toLocaleString() ?? 0}</p>
                <p className="text-sm font-semibold text-gray-700 mt-1">With Audio Recording</p>
              </div>
            </div>
            {stats.total_translations > 0 && (
              <div className="mt-4">
                <div className="flex justify-between text-xs text-gray-500 mb-1">
                  <span>Audio coverage</span>
                  <span>{Math.round(((stats.audio_recordings ?? 0) / stats.total_translations) * 100)}%</span>
                </div>
                <div className="h-3 bg-gray-100 rounded-full overflow-hidden">
                  <div className="h-full bg-liberia-red rounded-full transition-all"
                    style={{ width: `${Math.round(((stats.audio_recordings ?? 0) / stats.total_translations) * 100)}%` }} />
                </div>
              </div>
            )}
          </div>

          {/* Per-language bar chart */}
          <div className="bg-white border border-gray-100 shadow-sm rounded-xl p-5">
            <h3 className="font-black text-gray-800 mb-1">Translations per Language</h3>
            <p className="text-xs text-gray-400 mb-4">Red bar = total · lighter overlay = validated · each language needs 3 translations per sentence to lock it.</p>
            <div className="space-y-0.5">
              {langs.map((l) => {
                const d = stats.per_language?.[l.value] || {};
                return (
                  <HBar key={l.value} label={l.label}
                    value={d.total || 0}
                    secondValue={d.validated || 0}
                    secondLabel="Validated"
                    max={maxLangTotal} />
                );
              })}
            </div>
            <div className="flex gap-4 mt-3 text-xs text-gray-500">
              <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-liberia-red inline-block" />Total</span>
              <span className="flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm bg-liberia-red/20 inline-block" />Validated</span>
            </div>
          </div>

          {/* Locked samples */}
          <div className="bg-white border border-gray-100 shadow-sm rounded-xl p-5">
            <h3 className="font-black text-gray-800 mb-1">Fully Covered Sentences (Locked)</h3>
            <p className="text-xs text-gray-400 mb-4">A sentence is locked per language once it has received 3 translations. This shows collection completeness.</p>
            <div className="space-y-0.5">
              {langs.map((l) => {
                const locked = stats.per_language?.[l.value]?.locked_samples || 0;
                return (
                  <HBar key={l.value} label={l.label} value={locked} max={stats.total_samples} />
                );
              })}
            </div>
            <p className="text-xs text-gray-400 mt-2">out of {stats.total_samples} source sentences</p>
          </div>

          {/* Domain breakdown */}
          <div className="bg-white border border-gray-100 shadow-sm rounded-xl p-5">
            <h3 className="font-black text-gray-800 mb-1">Source Sentence Domains</h3>
            <p className="text-xs text-gray-400 mb-4">Distribution of English source sentences by topic — ensures the dataset covers diverse real-world contexts.</p>
            <div className="space-y-0.5">
              {stats.domain_breakdown?.sort((a, b) => b.sample_count - a.sample_count).map((d) => (
                <HBar key={d.domain} label={d.domain} value={d.sample_count} max={maxDomain} />
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

// ── Campaigns ────────────────────────────────────────────────────────────────

const CAMPAIGN_LANGS    = ['kpelle','bassa','grebo','vai','mende','loma','krahn','dan'];
const CAMPAIGN_DOMAINS  = ['','general','health','legal','education','news','conversational'];
const STATUS_BADGE_CAMP = {
  ACTIVE:    'bg-green-100 text-green-700',
  UPCOMING:  'bg-blue-100 text-blue-700',
  COMPLETED: 'bg-gray-100 text-gray-600',
  CANCELLED: 'bg-red-100 text-red-500',
};

const EMPTY_FORM = { title:'', description:'', language:'kpelle', domain:'', goal:100, start_date:'', end_date:'', badge_slug:'' };

function CampaignsTab() {
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading]     = useState(false);
  const [error, setError]         = useState('');
  const [form, setForm]           = useState(EMPTY_FORM);
  const [editing, setEditing]     = useState(null); // campaign id being edited
  const [saving, setSaving]       = useState(false);
  const [showForm, setShowForm]   = useState(false);

  const load = useCallback(() => {
    setLoading(true);
    listCampaigns()
      .then((r) => setCampaigns(r.data))
      .catch(() => setError('Failed to load campaigns.'))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => { load(); }, [load]);

  const setF = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    try {
      const payload = { ...form, goal: parseInt(form.goal, 10), domain: form.domain || null };
      if (editing) await updateCampaign(editing, payload);
      else         await createCampaign(payload);
      setForm(EMPTY_FORM); setEditing(null); setShowForm(false);
      load();
    } catch (err) {
      setError(err.response?.data?.error || 'Save failed.');
    } finally { setSaving(false); }
  };

  const handleEdit = (c) => {
    setForm({
      title: c.title, description: c.description || '', language: c.language,
      domain: c.domain || '', goal: c.goal,
      start_date: c.start_date?.slice(0,10), end_date: c.end_date?.slice(0,10),
      badge_slug: c.badge_slug || '',
    });
    setEditing(c.id); setShowForm(true);
  };

  const handleDelete = async (id) => {
    if (!confirm('Delete this campaign?')) return;
    await deleteCampaign(id).catch(() => {});
    load();
  };

  const handleToggle = async (c) => {
    await updateCampaign(c.id, { is_active: !c.is_active });
    load();
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-black text-gray-900">Campaigns</h1>
          <p className="text-sm text-gray-500 mt-0.5">Drive focused translation collection for specific languages or domains.</p>
        </div>
        <button onClick={() => { setForm(EMPTY_FORM); setEditing(null); setShowForm((v) => !v); }}
          className="bg-liberia-red hover:bg-red-800 text-white text-sm font-bold px-4 py-2 rounded-lg transition-colors">
          {showForm ? 'Cancel' : '+ New Campaign'}
        </button>
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      {/* Form */}
      {showForm && (
        <form onSubmit={handleSubmit} className="card mb-6 space-y-4">
          <h2 className="font-black text-gray-800">{editing ? 'Edit Campaign' : 'New Campaign'}</h2>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-gray-600 mb-1">Title *</label>
              <input required value={form.title} onChange={setF('title')} className="input-field" placeholder="e.g. Kpelle Health Month" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-gray-600 mb-1">Description</label>
              <textarea rows={2} value={form.description} onChange={setF('description')} className="input-field resize-none" placeholder="Brief description shown to contributors…" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Language *</label>
              <select required value={form.language} onChange={setF('language')} className="input-field bg-white">
                {CAMPAIGN_LANGS.map(l => <option key={l} value={l}>{l}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Domain (optional)</label>
              <select value={form.domain} onChange={setF('domain')} className="input-field bg-white">
                {CAMPAIGN_DOMAINS.map(d => <option key={d} value={d}>{d || 'All domains'}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Goal (translations) *</label>
              <input required type="number" min="1" value={form.goal} onChange={setF('goal')} className="input-field" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Badge slug (optional)</label>
              <input value={form.badge_slug} onChange={setF('badge_slug')} className="input-field" placeholder="e.g. campaign_hero" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">Start Date *</label>
              <input required type="date" value={form.start_date} onChange={setF('start_date')} className="input-field" />
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-600 mb-1">End Date *</label>
              <input required type="date" value={form.end_date} onChange={setF('end_date')} className="input-field" />
            </div>
          </div>
          <button type="submit" disabled={saving} className="bg-liberia-red hover:bg-red-800 disabled:opacity-60 text-white font-bold px-6 py-2 rounded-lg text-sm">
            {saving ? 'Saving…' : editing ? 'Save Changes' : 'Create Campaign'}
          </button>
        </form>
      )}

      {/* List */}
      {loading ? <p className="text-sm text-gray-400">Loading…</p> : campaigns.length === 0 ? (
        <div className="card text-center py-12 text-gray-400">
          <p className="text-3xl mb-2">🎯</p>
          <p className="font-semibold">No campaigns yet. Create one to focus contributor efforts.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {campaigns.map((c) => (
            <div key={c.id} className="card">
              <div className="flex items-start justify-between gap-4 flex-wrap">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <h3 className="font-black text-gray-900">{c.title}</h3>
                    <span className={`text-xs font-bold px-2 py-0.5 rounded-full ${STATUS_BADGE_CAMP[c.derived_status] || 'bg-gray-100 text-gray-500'}`}>
                      {c.derived_status}
                    </span>
                    <span className="text-xs font-semibold text-gray-500 capitalize">{c.language}</span>
                    {c.domain && <span className="text-xs text-gray-400 capitalize">{c.domain}</span>}
                  </div>
                  {c.description && <p className="text-sm text-gray-500 mb-2">{c.description}</p>}
                  <p className="text-xs text-gray-400">
                    {new Date(c.start_date).toLocaleDateString()} → {new Date(c.end_date).toLocaleDateString()}
                    {' · '}{c.creator?.name}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button onClick={() => handleEdit(c)} className="text-xs text-liberia-blue font-semibold hover:underline">Edit</button>
                  <button onClick={() => handleToggle(c)} className="text-xs text-amber-600 font-semibold hover:underline">
                    {c.is_active ? 'Deactivate' : 'Activate'}
                  </button>
                  <button onClick={() => handleDelete(c.id)} className="text-xs text-red-500 font-semibold hover:underline">Delete</button>
                </div>
              </div>

              {/* Progress bar */}
              <div className="mt-3">
                <div className="flex justify-between text-xs text-gray-500 mb-1">
                  <span>{c.progress.toLocaleString()} / {c.goal.toLocaleString()} translations</span>
                  <span className="font-bold text-liberia-red">{c.pct}%</span>
                </div>
                <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div className="h-full bg-liberia-red rounded-full transition-all" style={{ width: `${c.pct}%` }} />
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Support Tickets ───────────────────────────────────────────────────────────

const STATUS_COLORS = {
  OPEN:        'bg-yellow-100 text-yellow-800',
  IN_PROGRESS: 'bg-blue-100 text-blue-800',
  RESOLVED:    'bg-green-100 text-green-800',
  CLOSED:      'bg-gray-100 text-gray-600',
};
const PRIORITY_COLORS = {
  LOW:    'bg-gray-100 text-gray-500',
  NORMAL: 'bg-blue-50 text-blue-600',
  HIGH:   'bg-orange-100 text-orange-700',
  URGENT: 'bg-red-100 text-red-700',
};
const ALL_STATUSES   = ['OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'];
const ALL_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'];
const ALL_CATEGORIES = ['GENERAL', 'TECHNICAL', 'TRANSLATION_QUALITY', 'ACCOUNT', 'DATA_REQUEST', 'FUNDING', 'OTHER'];

function SupportTab() {
  const [tickets, setTickets]       = useState([]);
  const [total, setTotal]           = useState(0);
  const [page, setPage]             = useState(1);
  const [filterStatus, setFilterStatus]     = useState('');
  const [filterCategory, setFilterCategory] = useState('');
  const [loading, setLoading]       = useState(false);
  const [error, setError]           = useState('');
  const [selected, setSelected]     = useState(null); // ticket being viewed
  const [stats, setStats]           = useState(null);

  // Detail panel state
  const [response, setResponse]     = useState('');
  const [newStatus, setNewStatus]   = useState('');
  const [newPriority, setNewPriority] = useState('');
  const [saving, setSaving]         = useState(false);
  const [saveMsg, setSaveMsg]       = useState('');

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    const params = { page, limit: 25 };
    if (filterStatus)   params.status   = filterStatus;
    if (filterCategory) params.category = filterCategory;
    Promise.all([
      listTickets(params),
      getTicketStats(),
    ])
      .then(([tRes, sRes]) => {
        setTickets(tRes.data.tickets);
        setTotal(tRes.data.total);
        setStats(sRes.data);
      })
      .catch(() => setError('Failed to load tickets.'))
      .finally(() => setLoading(false));
  }, [page, filterStatus, filterCategory]);

  useEffect(() => { load(); }, [load]);

  const openTicket = (t) => {
    setSelected(t);
    setResponse(t.response || '');
    setNewStatus(t.status);
    setNewPriority(t.priority);
    setSaveMsg('');
  };

  const saveTicket = async () => {
    if (!selected) return;
    setSaving(true);
    setSaveMsg('');
    try {
      const updated = await updateTicket(selected.id, {
        status:   newStatus,
        priority: newPriority,
        response: response,
      });
      setSaveMsg('Saved.');
      setSelected(updated.data);
      load();
    } catch {
      setSaveMsg('Failed to save.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <h1 className="text-2xl font-black text-gray-900 mb-1">Support Tickets</h1>
      <p className="text-gray-500 text-sm mb-6">Messages submitted via the Contact page.</p>

      {/* Stats row */}
      {stats && (
        <div className="flex flex-wrap gap-3 mb-6">
          {stats.by_status.map(s => (
            <span key={s.status} className={`text-xs font-semibold px-3 py-1.5 rounded-full ${STATUS_COLORS[s.status] || 'bg-gray-100 text-gray-600'}`}>
              {s.status}: {s._count}
            </span>
          ))}
        </div>
      )}

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      {/* Filters */}
      <div className="flex flex-wrap gap-3 mb-4">
        <select value={filterStatus} onChange={e => { setFilterStatus(e.target.value); setPage(1); }}
          className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm bg-white">
          <option value="">All Statuses</option>
          {ALL_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={filterCategory} onChange={e => { setFilterCategory(e.target.value); setPage(1); }}
          className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm bg-white">
          <option value="">All Categories</option>
          {ALL_CATEGORIES.map(c => <option key={c} value={c}>{c.replace(/_/g, ' ')}</option>)}
        </select>
        <button onClick={load} className="btn-secondary text-xs px-3 py-1.5">Refresh</button>
      </div>

      <div className="flex gap-6">
        {/* Ticket list */}
        <div className="flex-1 min-w-0">
          <div className="card overflow-x-auto">
            {loading ? <p className="text-sm text-gray-400">Loading…</p> : tickets.length === 0 ? (
              <p className="text-sm text-gray-400 py-4 text-center">No tickets found.</p>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b text-left text-gray-500">
                    <th className="pb-2 font-medium">Subject</th>
                    <th className="pb-2 font-medium hidden sm:table-cell">Category</th>
                    <th className="pb-2 font-medium">Status</th>
                    <th className="pb-2 font-medium hidden md:table-cell">Priority</th>
                    <th className="pb-2 font-medium hidden lg:table-cell">From</th>
                    <th className="pb-2 font-medium hidden lg:table-cell">Date</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {tickets.map(t => (
                    <tr
                      key={t.id}
                      onClick={() => openTicket(t)}
                      className={`hover:bg-gray-50 cursor-pointer ${selected?.id === t.id ? 'bg-blue-50' : ''}`}
                    >
                      <td className="py-2 pr-3 font-medium text-gray-800 max-w-[180px] truncate">{t.subject}</td>
                      <td className="py-2 pr-3 hidden sm:table-cell">
                        <span className="text-xs text-gray-500">{t.category.replace(/_/g, ' ')}</span>
                      </td>
                      <td className="py-2 pr-3">
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${STATUS_COLORS[t.status]}`}>{t.status}</span>
                      </td>
                      <td className="py-2 pr-3 hidden md:table-cell">
                        <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${PRIORITY_COLORS[t.priority]}`}>{t.priority}</span>
                      </td>
                      <td className="py-2 pr-3 hidden lg:table-cell text-gray-500 text-xs">{t.name}</td>
                      <td className="py-2 text-gray-400 text-xs hidden lg:table-cell">
                        {new Date(t.created_at).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          {/* Pagination */}
          {total > 25 && (
            <div className="flex justify-between items-center mt-3 text-sm text-gray-500">
              <span>{total} tickets total</span>
              <div className="flex gap-2">
                <button disabled={page === 1} onClick={() => setPage(p => p - 1)} className="btn-secondary text-xs px-3 py-1 disabled:opacity-40">Prev</button>
                <button disabled={page * 25 >= total} onClick={() => setPage(p => p + 1)} className="btn-secondary text-xs px-3 py-1 disabled:opacity-40">Next</button>
              </div>
            </div>
          )}
        </div>

        {/* Detail panel */}
        {selected && (
          <div className="w-80 flex-shrink-0 bg-white rounded-xl border border-gray-100 shadow-sm p-5 space-y-4 text-sm self-start">
            <div className="flex items-start justify-between">
              <h3 className="font-black text-gray-800 leading-snug">{selected.subject}</h3>
              <button onClick={() => setSelected(null)} className="text-gray-400 hover:text-gray-600 text-lg leading-none ml-2">×</button>
            </div>

            <div className="text-xs text-gray-500 space-y-1">
              <div><span className="font-semibold text-gray-700">From:</span> {selected.name} ({selected.email})</div>
              <div><span className="font-semibold text-gray-700">Category:</span> {selected.category.replace(/_/g, ' ')}</div>
              <div><span className="font-semibold text-gray-700">Submitted:</span> {new Date(selected.created_at).toLocaleString()}</div>
              {selected.contributor && (
                <div><span className="font-semibold text-gray-700">Account:</span> Rep {selected.contributor.reputation_score?.toFixed(1)}</div>
              )}
            </div>

            <div className="bg-gray-50 rounded-lg p-3 text-gray-700 text-xs leading-relaxed max-h-40 overflow-y-auto">
              {selected.message}
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-gray-700">Status</label>
              <select value={newStatus} onChange={e => setNewStatus(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-xs bg-white">
                {ALL_STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-gray-700">Priority</label>
              <select value={newPriority} onChange={e => setNewPriority(e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-xs bg-white">
                {ALL_PRIORITIES.map(p => <option key={p} value={p}>{p}</option>)}
              </select>
            </div>

            <div className="space-y-2">
              <label className="block text-xs font-semibold text-gray-700">Internal Response / Notes</label>
              <textarea
                rows={4}
                value={response}
                onChange={e => setResponse(e.target.value)}
                placeholder="Add a note or response…"
                className="w-full border border-gray-300 rounded-lg px-2 py-1.5 text-xs resize-none focus:outline-none focus:ring-1 focus:ring-liberia-blue"
              />
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={saveTicket}
                disabled={saving}
                className="bg-liberia-blue hover:bg-blue-900 disabled:opacity-60 text-white font-semibold px-4 py-1.5 rounded-lg text-xs transition-colors"
              >
                {saving ? 'Saving…' : 'Save Changes'}
              </button>
              {saveMsg && <span className="text-xs text-gray-500">{saveMsg}</span>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Donations ─────────────────────────────────────────────────────────────────

const PROVIDER_COLORS = {
  STRIPE:   'bg-indigo-100 text-indigo-700',
  MTN_MOMO: 'bg-yellow-100 text-yellow-800',
};
const DONATION_STATUS_COLORS = {
  COMPLETED: 'bg-green-100 text-green-700',
  PENDING:   'bg-yellow-100 text-yellow-700',
  FAILED:    'bg-red-100 text-red-600',
  CANCELLED: 'bg-gray-100 text-gray-500',
};

function DonationsTab() {
  const [donations, setDonations] = useState([]);
  const [total, setTotal]         = useState(0);
  const [stats, setStats]         = useState([]);
  const [page, setPage]           = useState(1);
  const [filterStatus, setFilter] = useState('');
  const [filterProvider, setProvider] = useState('');
  const [loading, setLoading]     = useState(false);
  const [error, setError]         = useState('');

  const load = useCallback(() => {
    setLoading(true);
    setError('');
    const params = { page, limit: 50 };
    if (filterStatus)   params.status   = filterStatus;
    if (filterProvider) params.provider = filterProvider;
    listDonations(params)
      .then((r) => { setDonations(r.data.donations); setTotal(r.data.total); setStats(r.data.stats || []); })
      .catch(() => setError('Failed to load donations.'))
      .finally(() => setLoading(false));
  }, [page, filterStatus, filterProvider]);

  useEffect(() => { load(); }, [load]);

  const totalRaised = stats
    .filter((s) => s.status === 'COMPLETED')
    .reduce((sum, s) => sum + (s._sum?.amount || 0), 0);

  return (
    <div>
      <h1 className="text-2xl font-black text-gray-900 mb-1">Donations</h1>
      <p className="text-sm text-gray-500 mb-6">All donation transactions via Stripe and MTN Mobile Money.</p>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <div className="bg-liberia-red text-white rounded-xl p-4 text-center">
          <p className="text-3xl font-black">${totalRaised.toFixed(2)}</p>
          <p className="text-red-100 text-xs mt-1">Total Raised</p>
        </div>
        {['COMPLETED', 'PENDING', 'FAILED'].map((s) => {
          const row = stats.find((r) => r.status === s);
          return (
            <div key={s} className="bg-white border border-gray-100 shadow-sm rounded-xl p-4 text-center">
              <p className="text-2xl font-black text-gray-800">{row?._count ?? 0}</p>
              <p className="text-xs text-gray-500 mt-1 capitalize">{s.toLowerCase()}</p>
            </div>
          );
        })}
      </div>

      <ErrorBanner message={error} onDismiss={() => setError('')} />

      <div className="flex flex-wrap gap-3 mb-4">
        <select value={filterStatus} onChange={(e) => { setFilter(e.target.value); setPage(1); }}
          className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm bg-white">
          <option value="">All Statuses</option>
          {['COMPLETED','PENDING','FAILED','CANCELLED'].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={filterProvider} onChange={(e) => { setProvider(e.target.value); setPage(1); }}
          className="border border-gray-300 rounded-lg px-3 py-1.5 text-sm bg-white">
          <option value="">All Methods</option>
          <option value="STRIPE">Stripe (Card)</option>
          <option value="MTN_MOMO">MTN Mobile Money</option>
        </select>
        <button onClick={load} className="btn-secondary text-xs px-3 py-1.5">Refresh</button>
        <span className="text-sm text-gray-400 self-center ml-auto">{total} records</span>
      </div>

      <div className="card overflow-x-auto">
        {loading ? <p className="text-sm text-gray-400">Loading…</p> : donations.length === 0 ? (
          <p className="text-sm text-gray-400 py-4 text-center">No donations yet.</p>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b text-left text-gray-500">
                <th className="pb-2 font-medium">Date</th>
                <th className="pb-2 font-medium">Donor</th>
                <th className="pb-2 font-medium">Amount</th>
                <th className="pb-2 font-medium">Method</th>
                <th className="pb-2 font-medium">Status</th>
                <th className="pb-2 font-medium">Message</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {donations.map((d) => (
                <tr key={d.id} className="hover:bg-gray-50">
                  <td className="py-2 text-xs text-gray-400">{new Date(d.created_at).toLocaleString()}</td>
                  <td className="py-2">
                    {d.is_anonymous ? (
                      <span className="text-gray-400 italic text-xs">Anonymous</span>
                    ) : (
                      <div>
                        <p className="font-medium text-gray-800">{d.donor_name || '—'}</p>
                        <p className="text-xs text-gray-400">{d.donor_email || ''}</p>
                      </div>
                    )}
                  </td>
                  <td className="py-2 font-black text-gray-800">
                    {d.amount.toFixed(2)} <span className="text-xs font-normal text-gray-400">{d.currency}</span>
                  </td>
                  <td className="py-2">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${PROVIDER_COLORS[d.provider] || 'bg-gray-100 text-gray-600'}`}>
                      {d.provider === 'STRIPE' ? '💳 Card' : '📱 MTN'}
                    </span>
                  </td>
                  <td className="py-2">
                    <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${DONATION_STATUS_COLORS[d.status] || 'bg-gray-100'}`}>
                      {d.status}
                    </span>
                  </td>
                  <td className="py-2 text-xs text-gray-500 max-w-xs truncate">{d.message || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {total > 50 && (
        <div className="flex justify-between items-center mt-3 text-sm text-gray-500">
          <span>{total} total</span>
          <div className="flex gap-2">
            <button disabled={page === 1} onClick={() => setPage((p) => p - 1)} className="btn-secondary text-xs px-3 py-1 disabled:opacity-40">Prev</button>
            <button disabled={page * 50 >= total} onClick={() => setPage((p) => p + 1)} className="btn-secondary text-xs px-3 py-1 disabled:opacity-40">Next</button>
          </div>
        </div>
      )}
    </div>
  );
}
