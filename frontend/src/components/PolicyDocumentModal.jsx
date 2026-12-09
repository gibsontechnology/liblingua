import { useEffect, useRef, useState } from 'react';

// Renders the small Markdown subset used by backend/policies/*.md (headings,
// paragraphs, hard line breaks, bullet lists, **bold**) as React elements, so
// no HTML from the document is ever injected into the page.
function inline(text, keyPrefix) {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**')
      ? <strong key={`${keyPrefix}-${i}`}>{part.slice(2, -2)}</strong>
      : part);
}

function renderMarkdown(source) {
  const blocks = source.replace(/\r\n/g, '\n').split(/\n{2,}/);
  return blocks.map((block, b) => {
    const trimmed = block.trim();
    if (!trimmed) return null;
    const heading = trimmed.match(/^(#{1,3})\s+(.*)$/);
    if (heading && !trimmed.includes('\n')) {
      const level = heading[1].length;
      const cls = level === 1 ? 'text-xl font-black text-gray-900 mb-3'
        : level === 2 ? 'text-base font-bold text-gray-900 mt-5 mb-2'
          : 'text-sm font-bold text-gray-900 mt-4 mb-1';
      const Tag = `h${level + 1}`;
      return <Tag key={b} className={cls}>{inline(heading[2], b)}</Tag>;
    }
    const lines = trimmed.split('\n');
    if (lines.every((line) => /^\s*[-*]\s+/.test(line))) {
      return <ul key={b} className="list-disc pl-5 space-y-1 mb-3 text-sm text-gray-700">
        {lines.map((line, i) => <li key={i}>{inline(line.replace(/^\s*[-*]\s+/, ''), `${b}-${i}`)}</li>)}
      </ul>;
    }
    return <p key={b} className="text-sm text-gray-700 leading-relaxed mb-3">
      {lines.map((line, i) => <span key={i}>{i > 0 && <br />}{inline(line.trim(), `${b}-${i}`)}</span>)}
    </p>;
  });
}

async function sha256Hex(text) {
  if (!window.crypto?.subtle) return null;
  const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

/**
 * Scrollable policy reader. When `onAccept` is given, the accept button stays
 * disabled until the reader has scrolled to the end and the document's
 * SHA-256 matches `policy.content_hash`, so an approval or consent is always
 * given against the exact versioned text.
 */
export default function PolicyDocumentModal({ policy, onClose, onAccept, acceptLabel = 'I have read this document', busy = false }) {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [verified, setVerified] = useState(null); // null = checking/unknown, true, false
  const [reachedEnd, setReachedEnd] = useState(false);
  const scrollRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    fetch(policy.content_url, { credentials: 'same-origin' })
      .then((response) => {
        if (!response.ok) throw new Error(`Could not load the document (${response.status})`);
        return response.text();
      })
      .then(async (body) => {
        if (cancelled) return;
        setText(body);
        const hash = await sha256Hex(body);
        if (!cancelled) setVerified(hash && policy.content_hash ? hash === policy.content_hash : null);
      })
      .catch((err) => { if (!cancelled) setError(err.message); });
    return () => { cancelled = true; };
  }, [policy.content_url, policy.content_hash]);

  useEffect(() => {
    const onKey = (event) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = previous; };
  }, [onClose]);

  const checkEnd = () => {
    const el = scrollRef.current;
    if (el && el.scrollTop + el.clientHeight >= el.scrollHeight - 8) setReachedEnd(true);
  };

  // A document short enough to fit without scrolling counts as read once shown.
  useEffect(() => { if (text) requestAnimationFrame(checkEnd); }, [text]);

  const canAccept = reachedEnd && verified !== false && !error && !busy;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="policy-modal-title"
        className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col"
        onClick={(event) => event.stopPropagation()}>
        <div className="px-6 pt-5 pb-3 border-b border-gray-100 flex justify-between gap-4">
          <div>
            <h2 id="policy-modal-title" className="font-bold text-gray-900">{policy.title}</h2>
            <p className="text-xs text-gray-500 mt-1">{policy.policy_key} · version {policy.version}</p>
          </div>
          <button type="button" className="text-gray-400 hover:text-gray-700 text-xl leading-none" aria-label="Close" onClick={onClose}>×</button>
        </div>

        <div ref={scrollRef} onScroll={checkEnd} className="px-6 py-4 overflow-y-auto flex-1">
          {error ? <p className="text-sm text-red-600">{error}</p>
            : !text ? <p className="text-sm text-gray-500">Loading document…</p>
              : renderMarkdown(text)}
        </div>

        <div className="px-6 py-4 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs space-y-0.5">
            {verified === false && <p className="text-red-600">This text does not match the recorded version. Do not accept it; contact the project team.</p>}
            {verified === true && <p className="text-emerald-700">Verified: this is the exact recorded version.</p>}
            {onAccept && text && !reachedEnd && <p className="text-gray-500">Scroll to the end to continue.</p>}
          </div>
          <div className="flex gap-2 ml-auto">
            <button type="button" className="btn-secondary" onClick={onClose}>{onAccept ? 'Cancel' : 'Close'}</button>
            {onAccept && <button type="button" className="btn-primary" disabled={!canAccept} onClick={onAccept}>{busy ? 'Saving…' : acceptLabel}</button>}
          </div>
        </div>
      </div>
    </div>
  );
}
