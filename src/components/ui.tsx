import { useState, type ReactNode } from 'react';
import type { Breakdown } from '../lib/logic';

export function Stepper({ value, onChange, step = 1, placeholder, label, min = 0 }: {
  value?: number; onChange: (v: number | undefined) => void; step?: number; placeholder?: string; label?: string; min?: number;
}) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? (value === undefined ? '' : String(value));
  const bump = (d: number) => {
    const v = Math.max(min, Math.round(((value ?? 0) + d) * 100) / 100);
    setText(null);
    onChange(v);
  };
  return (
    <div>
      <div className="stepper">
        <button type="button" aria-label={`Less ${label ?? ''}`} onClick={() => bump(-step)}>−</button>
        <input
          inputMode="decimal"
          autoComplete="off"
          type="text"
          value={shown}
          placeholder={placeholder}
          aria-label={label}
          onFocus={(e) => e.target.select()}
          onChange={(e) => {
            const t = e.target.value.replace(',', '.');
            setText(t);
            if (t.trim() === '') onChange(undefined);
            else if (!isNaN(Number(t))) onChange(Number(t));
          }}
          onBlur={() => setText(null)}
        />
        <button type="button" aria-label={`More ${label ?? ''}`} onClick={() => bump(step)}>+</button>
      </div>
      {label && <div className="unit-tag">{label}</div>}
    </div>
  );
}

export function Sheet({ onClose, children, title, full, header }: { onClose: () => void; children: ReactNode; title?: string; full?: boolean; header?: ReactNode }) {
  return (
    <div className="sheet-bg" onClick={onClose}>
      <div className={`sheet ${full ? 'full' : ''}`} onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="sheet-head">
          <div className="grab" />
          {title && <div className="row between"><h2>{title}</h2><button className="btn xs ghost" onClick={onClose}>Close</button></div>}
          {header}
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

/** A search box that keeps Chrome's password / card / address bar away. */
export function SearchInput({ value, onChange, placeholder, autoFocus }: { value: string; onChange: (v: string) => void; placeholder: string; autoFocus?: boolean }) {
  return (
    <div className="search">
      <span className="search-ico" aria-hidden>⌕</span>
      <input
        className="field"
        type="search"
        role="searchbox"
        name="slay-search"
        inputMode="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck={false}
        data-lpignore="true"
        data-form-type="other"
        autoFocus={autoFocus}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
      {value && <button type="button" className="search-clear" aria-label="Clear search" onClick={() => onChange('')}>✕</button>}
    </div>
  );
}

export function Chips<T extends string>({ options, value, onChange, wrap }: { options: { v: T; label: string }[]; value?: T; onChange: (v: T) => void; wrap?: boolean }) {
  return (
    <div className={`chips ${wrap ? 'wrap' : ''}`}>
      {options.map((o) => (
        <button key={o.v} type="button" className={`chip ${value === o.v ? 'on' : ''}`} onClick={() => onChange(o.v)}>{o.label}</button>
      ))}
    </div>
  );
}

export function MuscleChart({ b, onTap, selected }: { b: Breakdown; onTap?: (m: string) => void; selected?: string | null }) {
  if (!b.totalSets) return null;
  const rows = [...b.primary];
  return (
    <div>
      <div className="row between"><h3>Share of strength sets</h3><span className="muted small">{b.totalSets} working sets</span></div>
      <div className="mt">
        {rows.map((r) => (
          <div key={r.muscle}>
            <div className="bar-row" onClick={() => onTap?.(r.muscle)}>
              <span className="small" style={{ fontWeight: 600 }}>{r.muscle}</span>
              <div className="bar"><div style={{ width: `${Math.round(r.share * 100)}%` }} /></div>
              <span className="small" style={{ textAlign: 'right' }}>{Math.round(r.share * 100)}%</span>
            </div>
            {selected === r.muscle && (
              <div className="info small" style={{ marginBottom: 6 }}>
                {r.from.map((f) => <div key={f.exerciseId}>{fmtN(f.sets)} set{f.sets === 1 ? '' : 's'} from {f.name}</div>)}
              </div>
            )}
          </div>
        ))}
        {b.unassigned > 0 && (
          <div className="bar-row">
            <span className="small muted">Unassigned</span>
            <div className="bar"><div style={{ width: `${Math.round((b.unassigned / b.totalSets) * 100)}%`, background: 'var(--muted)' }} /></div>
            <span className="small" style={{ textAlign: 'right' }}>{Math.round((b.unassigned / b.totalSets) * 100)}%</span>
          </div>
        )}
      </div>
      {b.secondary.length > 0 && (
        <p className="small muted mt">Secondary muscles (listed separately): {b.secondary.map((s) => `${s.muscle} ${s.sets} set${s.sets === 1 ? '' : 's'}`).join(', ')}</p>
      )}
      <p className="tiny muted mt">This estimates how your sets were distributed. It cannot measure muscle activation. Warm-ups are excluded; each working set counts once and is split equally among its primary muscles.</p>
    </div>
  );
}

const fmtN = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

export function TrendChart({ points, unit }: { points: { x: number; y: number; label?: string }[]; unit?: string }) {
  if (points.length < 2) return <p className="muted small">Log this a couple of times to see a trend.</p>;
  const W = 320, H = 160, P = 24;
  const xs = points.map((p) => p.x), ys = points.map((p) => p.y);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  const y0 = Math.min(...ys), y1 = Math.max(...ys);
  const sx = (x: number) => P + ((x - x0) / Math.max(1, x1 - x0)) * (W - 2 * P);
  const sy = (y: number) => H - P - ((y - y0) / Math.max(1e-9, y1 - y0 || 1)) * (H - 2 * P);
  const d = points.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
  return (
    <svg className="chart" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Trend">
      <line x1={P} x2={W - P} y1={H - P} y2={H - P} stroke="var(--line)" />
      <path d={d} fill="none" stroke="var(--lilac)" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
      {points.map((p, i) => <circle key={i} cx={sx(p.x)} cy={sy(p.y)} r={4} fill="var(--lilac)" />)}
      <text x={P} y={14} fill="var(--muted)" fontSize="11">{fmtN(y1)}{unit ? ` ${unit}` : ''}</text>
      <text x={P} y={H - 6} fill="var(--muted)" fontSize="11">{fmtN(y0)}{unit ? ` ${unit}` : ''}</text>
    </svg>
  );
}

export function confirmAction(msg: string) {
  return window.confirm(msg);
}

/** A large, easy-to-see arrow. `circle` puts it in a tappable round badge. */
export function Chevron({ dir, circle = true }: { dir: 'left' | 'right' | 'up' | 'down'; circle?: boolean }) {
  const rot = { right: 0, down: 90, left: 180, up: 270 }[dir];
  const svg = (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden style={{ transform: `rotate(${rot}deg)`, display: 'block' }}>
      <path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
  return circle ? <span className="chev">{svg}</span> : svg;
}
