import { useEffect, useRef, useState } from 'react';
import { useData } from '../lib/hooks';
import { Chips } from '../components/ui';
import type { Exercise } from '../lib/types';
import { saveExercise } from '../lib/actions';
import { uid } from '../lib/db';
import { readText, type OcrStage } from '../lib/ocr';
import { exerciseFromTemplate, suggestFromText, type Resolved, type Suggestion } from '../lib/scanMatch';

type Phase = { k: 'intro' } | { k: 'working'; stage: OcrStage; progress?: number } | { k: 'done'; text: string; results: Suggestion[] } | { k: 'error' };

/**
 * Scan machine: photograph the machine's name plate (or pick a photo) and get
 * exercise suggestions. Reading happens on the phone; the photo is never
 * uploaded or saved, and is dropped when you leave this screen.
 */
export function ScanMachine({ onPick, onSearch, onCreate }: {
  onPick: (e: Exercise) => void;
  onSearch: () => void;
  onCreate: () => void;
}) {
  const { exercises, settings } = useData();
  const [phase, setPhase] = useState<Phase>({ k: 'intro' });
  const [photo, setPhoto] = useState<string | null>(null);
  const [mainKey, setMainKey] = useState<string | null>(null);
  const [option, setOption] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const camRef = useRef<HTMLInputElement>(null);
  const pickRef = useRef<HTMLInputElement>(null);

  // Discard the photo when it is replaced or the screen closes.
  useEffect(() => () => { if (photo) URL.revokeObjectURL(photo); }, [photo]);

  const run = async (file: File | undefined) => {
    if (!file) return;
    setPhoto(URL.createObjectURL(file));
    setMainKey(null);
    setOption(null);
    setPhase({ k: 'working', stage: 'preparing' });
    try {
      const text = await readText(file, (stage, progress) => setPhase({ k: 'working', stage, progress }));
      const results = suggestFromText(text, exercises.filter((e) => !e.deleted));
      setPhase({ k: 'done', text, results });
    } catch (err) {
      console.error('Scan failed', err);
      setPhase({ k: 'error' });
    }
  };

  const confirm = async (r: Resolved) => {
    if (r.existing) return onPick(r.existing);
    if (!r.template) return;
    setSaving(true);
    try {
      onPick(await saveExercise(exerciseFromTemplate(r.template, uid(), settings.defaultUnit)));
    } finally {
      setSaving(false);
    }
  };

  const inputs = (
    <>
      <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { run(e.target.files?.[0]); e.target.value = ''; }} />
      <input ref={pickRef} type="file" accept="image/*" hidden onChange={(e) => { run(e.target.files?.[0]); e.target.value = ''; }} />
    </>
  );
  const photoButtons = (again = false) => (
    <div className="row mt">
      <button className="btn primary grow" onClick={() => camRef.current?.click()}>📷 {again ? 'Scan again' : 'Take photo'}</button>
      <button className="btn grow" onClick={() => pickRef.current?.click()}>🖼 Choose photo</button>
    </div>
  );
  const fallback = (
    <div className="row mt">
      <button className="btn sm grow" onClick={onSearch}>🔎 Search instead</button>
      <button className="btn sm grow" onClick={onCreate}>+ Custom exercise</button>
    </div>
  );

  if (phase.k === 'intro') {
    return (
      <div>
        {inputs}
        <p className="small">Take a close photo of the machine's <b>name plate or label</b> (for example “Leg Press” or “Seated Row”). Slay It reads the words and suggests the exercise.</p>
        <div className="banner mt">🔒 The photo is read on your phone and never uploaded or saved. It's discarded when you leave this screen. Your camera is only used when you tap Take photo.</div>
        {photoButtons()}
        <p className="small muted mt">The first scan downloads the text reader (about 7 MB), then it works offline.</p>
        {fallback}
      </div>
    );
  }

  const thumb = photo && <img src={photo} alt="Your photo" style={{ width: 72, height: 72, objectFit: 'cover', borderRadius: 12, flex: 'none' }} />;

  if (phase.k === 'working') {
    return (
      <div>
        {inputs}
        <div className="row">
          {thumb}
          <div className="grow">
            <div style={{ fontWeight: 600 }}>{phase.stage === 'preparing' ? 'Getting the text reader ready…' : 'Reading the label…'}</div>
            <div className="small muted">{phase.stage === 'reading' && phase.progress ? `${Math.round(phase.progress * 100)}%` : 'This can take a few seconds.'}</div>
          </div>
        </div>
        {fallback}
      </div>
    );
  }

  if (phase.k === 'error') {
    return (
      <div>
        {inputs}
        <div className="banner warn">The scan didn't work this time. Check your connection for the first scan, or search for the exercise instead.</div>
        {photoButtons(true)}
        {fallback}
      </div>
    );
  }

  const { text, results } = phase;
  const read = text.replace(/\s+/g, ' ').trim();
  const main = results.find((r) => r.key === mainKey) ?? results[0];
  const chosen = main ? (main.options.length === 1 ? 0 : option) : null;
  const others = results.filter((r) => r !== main);

  return (
    <div>
      {inputs}
      <div className="row">
        {thumb}
        <div className="grow small">
          <div className="muted">Read from your photo:</div>
          <div style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{read ? `“${read.length > 90 ? read.slice(0, 90) + '…' : read}”` : 'No words found'}</div>
        </div>
      </div>

      {!main ? (
        <>
          <div className="banner warn mt">No machine name found. Try again closer to the name plate, in good light, holding steady. Or search below.</div>
          {photoButtons(true)}
          {fallback}
        </>
      ) : (
        <>
          <div className="card accent mt">
            <div className="small muted">{others.length ? 'Most likely' : 'Looks like'}</div>
            <h3 style={{ margin: '2px 0' }}>{main.title}</h3>
            <div className="small muted">{main.description}</div>
            {main.question && (
              <div className="mt">
                <div style={{ fontWeight: 600 }} className="small">{main.question}</div>
                <div className="mt" style={{ marginTop: 8 }}>
                  <Chips wrap value={chosen === null ? undefined : String(chosen)} onChange={(v) => setOption(Number(v))} options={main.options.map((o, i) => ({ v: String(i), label: o.label }))} />
                </div>
              </div>
            )}
            {chosen !== null && (
              <div className="mt">
                {main.options[chosen].candidates.map((c) => (
                  <Candidate key={c.existing?.id ?? c.template!.name} r={c} disabled={saving} onConfirm={() => confirm(c)} />
                ))}
              </div>
            )}
          </div>
          {others.length > 0 && (
            <div className="mt">
              <div className="small muted">Not it? Other possibilities:</div>
              <div className="mt" style={{ marginTop: 8 }}>
                <Chips wrap value={undefined} onChange={(k) => { setMainKey(k); setOption(null); }} options={others.map((o) => ({ v: o.key, label: o.title }))} />
              </div>
            </div>
          )}
          {photoButtons(true)}
          {fallback}
        </>
      )}
    </div>
  );
}

function Candidate({ r, onConfirm, disabled }: { r: Resolved; onConfirm: () => void; disabled?: boolean }) {
  const e = r.existing;
  const t = r.template!;
  const name = e ? e.name : t.name;
  const muscles = e ? (e.type === 'cardio' ? 'Cardio' : e.primaryMuscles.join(', ')) : (t.type === 'cardio' ? 'Cardio' : t.primary.join(', '));
  return (
    <div className="list-item" onClick={disabled ? undefined : onConfirm}>
      <div className="grow">
        <div style={{ fontWeight: 600 }}>{e?.favorite ? '★ ' : ''}{name}</div>
        <div className="small muted">{e ? 'Your exercise' : 'New exercise, saved when you add it'}{muscles ? ` · ${muscles}` : ''}{e?.setup?.machine ? ` · ${e.setup.machine}` : ''}</div>
      </div>
      <button className="btn sm primary" disabled={disabled}>Add</button>
    </div>
  );
}
