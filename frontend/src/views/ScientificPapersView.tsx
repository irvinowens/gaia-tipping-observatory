import React, { useEffect, useMemo, useState } from 'react';
import DOMPurify from 'dompurify';
import katex from 'katex';
import 'katex/dist/katex.min.css';
import { BookOpen, ExternalLink, Printer } from 'lucide-react';
import { PaperDocument } from '../types';
import { trackSiteEvent } from '../utils/telemetry';

interface ScientificPapersViewProps {
  papers: PaperDocument[];
  githubUrl: string;
}

const KATEX_SAFE_OPTS = {
  throwOnError: false,
  trust: false,
  maxExpand: 500,
  maxSize: 10,
} as const;

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderInline(text: string): string {
  // 1. Extract inline math $...$ before escaping HTML
  const mathSlots: string[] = [];
  const withSlots = text.replace(/\$([^$\n]+?)\$/g, (_m, expr) => {
    let rendered: string;
    try {
      rendered = katex.renderToString(expr.trim(), { ...KATEX_SAFE_OPTS, displayMode: false });
    } catch {
      rendered = `<code>${escapeHtml(expr)}</code>`;
    }
    mathSlots.push(rendered);
    return `@@MATH${mathSlots.length - 1}@@`;
  });

  // 2. Escape remaining HTML, protect markdown backslash escapes, and apply inline formatting
  let out = escapeHtml(withSlots);
  const escSlots: string[] = [];
  out = out.replace(/\\([*_`[\]])/g, (_m, ch) => {
    escSlots.push(ch);
    return `@@ESC${escSlots.length - 1}@@`;
  });
  out = out.replace(/`([^`]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<em>$1</em>');
  out = out.replace(/@@ESC(\d+)@@/g, (_m, idx) => escSlots[Number(idx)] || '');

  // 3. Restore KaTeX HTML slots
  out = out.replace(/@@MATH(\d+)@@/g, (_m, idx) => mathSlots[Number(idx)] || '');
  return out;
}

function renderDisplayMath(expr: string): string {
  try {
    return katex.renderToString(expr.trim(), { ...KATEX_SAFE_OPTS, displayMode: true });
  } catch {
    return `<pre>${escapeHtml(expr)}</pre>`;
  }
}

function renderMarkdownWithKatex(md: string): string {
  const lines = md.replace(/\r\n/g, '\n').split('\n');
  const html: string[] = [];
  let i = 0;

  while (i < lines.length) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Horizontal rule
    if (/^---+$/.test(trimmed)) {
      html.push('<hr />');
      i++;
      continue;
    }

    // Block Display Math $$...$$ (single line or multi-line)
    if (trimmed.startsWith('$$')) {
      let expr = trimmed.slice(2);
      if (expr.endsWith('$$') && expr.length >= 2) {
        expr = expr.slice(0, -2);
        i++;
      } else {
        i++;
        const buf = [expr];
        while (i < lines.length && !lines[i].trim().endsWith('$$')) {
          buf.push(lines[i]);
          i++;
        }
        if (i < lines.length) {
          buf.push(lines[i].trim().slice(0, -2));
          i++;
        }
        expr = buf.join('\n');
      }
      html.push(renderDisplayMath(expr));
      continue;
    }

    // Headings
    const hMatch = /^(#{1,4})\s+(.*)$/.exec(trimmed);
    if (hMatch) {
      const level = hMatch[1].length;
      html.push(`<h${level}>${renderInline(hMatch[2])}</h${level}>`);
      i++;
      continue;
    }

    // Markdown Tables
    if (trimmed.startsWith('|') && i + 1 < lines.length && /^\|[\s:|-]+\|$/.test(lines[i + 1].trim())) {
      const parseRow = (row: string) =>
        row
          .trim()
          .replace(/^\|/, '')
          .replace(/\|$/, '')
          .split('|')
          .map((c) => c.trim());
      const formatHeader = (h: string) =>
        renderInline(h).replace(/\(([^()]*<span class="katex"[\s\S]*?<\/span>[^()]*)\)/g, '<span style="white-space:nowrap">($1)</span>');
      const headers = parseRow(trimmed);
      i += 2; // skip header & separator
      const rows: string[][] = [];
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        rows.push(parseRow(lines[i]));
        i++;
      }
      const thead = `<thead><tr>${headers.map((h) => `<th>${formatHeader(h)}</th>`).join('')}</tr></thead>`;
      const tbody = `<tbody>${rows
        .map((r) => `<tr>${r.map((c) => `<td>${renderInline(c)}</td>`).join('')}</tr>`)
        .join('')}</tbody>`;
      html.push(`<div class="paper-table-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(`<li>${renderInline(lines[i].trim().replace(/^[-*]\s+/, ''))}</li>`);
        i++;
      }
      html.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // Ordered list (preserving continuation lines and display math blocks inside items)
    const startMatch = /^(\d+)\.\s+/.exec(trimmed);
    if (startMatch) {
      const startNum = Number(startMatch[1]);
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        const parts: string[] = [renderInline(lines[i].trim().replace(/^\d+\.\s+/, ''))];
        i++;
        // Absorb indented continuations or indented display math blocks belonging to this list item
        while (i < lines.length && (/^\s{2,}/.test(lines[i]) && lines[i].trim() !== '')) {
          const cont = lines[i].trim();
          if (cont.startsWith('$$') && cont.endsWith('$$') && cont.length > 4) {
            parts.push(renderDisplayMath(cont.slice(2, -2)));
          } else {
            parts.push(renderInline(cont));
          }
          i++;
        }
        items.push(`<li>${parts.join(' ')}</li>`);
      }
      html.push(`<ol${startNum > 1 ? ` start="${startNum}"` : ''}>${items.join('')}</ol>`);
      continue;
    }

    // Paragraph (join consecutive plain lines until blank or block starter)
    const paraLines: string[] = [trimmed];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4}\s|---+$|\$\$|\||[-*]\s|\d+\.\s)/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    html.push(`<p>${renderInline(paraLines.join(' '))}</p>`);
  }

  return DOMPurify.sanitize(html.join('\n'), {
    USE_PROFILES: { html: true, mathMl: true, svg: true },
    FORBID_TAGS: ['script', 'iframe', 'object', 'embed', 'form', 'input', 'textarea', 'button', 'base', 'meta'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus', 'onblur'],
    ALLOW_UNKNOWN_PROTOCOLS: false,
  });
}

export const ScientificPapersView: React.FC<ScientificPapersViewProps> = ({ papers, githubUrl }) => {
  const [activeId, setActiveId] = useState<string>(papers[0]?.id || 'paper1');
  const activePaper = papers.find((p) => p.id === activeId) || papers[0];

  useEffect(() => {
    if (activePaper?.id) {
      trackSiteEvent('paper_view', activePaper.id);
    }
  }, [activePaper?.id]);

  const renderedHtml = useMemo(
    () => (activePaper ? renderMarkdownWithKatex(activePaper.markdown) : ''),
    [activePaper]
  );

  return (
    <main className="editorial-page">
      <section className="papers-header">
        <div className="ed-container">
          <div className="eyebrow-row">
            <span className="eyebrow-tag">
              <BookOpen size={12} />
              <span>Open Scientific Pre-Prints &amp; Mathematical Specifications</span>
            </span>
            <span className="eyebrow-meta">Typeset with KaTeX &bull; 51 Lean 4.14.0 Machine-Checked Theorems &bull; Verified Against Live Telemetry</span>
          </div>
          <div className="section-header-ed" style={{ marginBottom: 0 }}>
            <h2>Two Audited Papers Underlying the GAIA Observatory</h2>
            <p>
              Every differential equation, stochastic survival hazard, IPCC AR6 verification benchmark, and Monte Carlo prior behind our tipping forecasts and Biosphere Habitability Index is published in full below and machine-checked in Lean 4 for external review.
            </p>
          </div>

          <div className="paper-switcher" role="tablist" aria-label="Select Scientific Paper">
            {papers.map((p) => (
              <button
                key={p.id}
                role="tab"
                aria-selected={activePaper?.id === p.id}
                className={`paper-tab-card ${activePaper?.id === p.id ? 'active' : ''}`}
                onClick={() => setActiveId(p.id)}
              >
                <div className="paper-tab-badge">{p.badge}</div>
                <div className="paper-tab-title">{p.shortTitle}</div>
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="ed-container">
        <div className="paper-toolbar">
          <div style={{ fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--ed-ink-muted)' }}>
            Source file: <code>papers/{activePaper?.filename}</code> &bull; Lean 4 proofs:{' '}
            <a
              href={`${githubUrl}/tree/main/formal_verification/GaiaFormal`}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: 'inherit', textDecoration: 'underline' }}
              onClick={() => trackSiteEvent('paper_action', 'lean_proofs', activePaper?.id || 'paper1')}
            >
              <code>formal_verification/GaiaFormal/</code>
            </a>
          </div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              className="btn-secondary-ed"
              style={{ padding: '8px 14px', fontSize: 13 }}
              onClick={() => {
                trackSiteEvent('paper_action', 'print_pdf', activePaper?.id || 'paper1');
                window.print();
              }}
            >
              <Printer size={14} />
              <span>Print / Save PDF</span>
            </button>
            <a
              href={`${githubUrl}/issues/new?template=scientific_critique.md`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-primary-ed"
              style={{ padding: '8px 15px', fontSize: 13, textDecoration: 'none' }}
              onClick={() => trackSiteEvent('paper_action', 'github_critique', activePaper?.id || 'paper1')}
            >
              <span>Submit Peer Critique on GitHub</span>
              <ExternalLink size={13} />
            </a>
          </div>
        </div>

        <article
          className="paper-sheet"
          dangerouslySetInnerHTML={{ __html: renderedHtml }}
        />
      </div>
    </main>
  );
};
