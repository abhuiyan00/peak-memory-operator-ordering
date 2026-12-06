import { useEffect } from 'react';
import { useHashRoute, Icon } from './ui.jsx';
import { useRun } from './run/RunContext.jsx';
import Overview from './views/Overview.jsx';
import Kitchen from './views/Kitchen.jsx';
import Lab from './views/Lab.jsx';
import Experiments from './views/Experiments.jsx';
import Notes from './views/Notes.jsx';

// The hash names stay as they were, so old links keep working; the labels say what each view is for.
const VIEWS = [['overview', 'Brief', Overview], ['kitchen', 'Learn', Kitchen], ['lab', 'Run', Lab], ['experiments', 'Evidence', Experiments], ['notes', 'Method', Notes]];
const typing = e => { const t = e.target; return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)); };

// The live session's state, in the header of every view.
function RunChip() {
  const run = useRun(), s = run && run.snap;
  if (!s || !s.jobs.length) return null;
  const pct = Math.round(100 * s.progress), state = s.active ? (run.paused ? 'paused' : 'live') : 'done';
  const text = state === 'live' ? `Running ${pct} %` : state === 'paused' ? `Paused ${pct} %` : 'Run finished';
  return (
    <a className="runchip" href="#lab" title="The live run (open the Run view)" aria-label={`${text}: open the Run view`}>
      <span className={'dot ' + state} aria-hidden="true" />{text}
      {state !== 'done' && <span className="bar" aria-hidden="true"><i style={{ width: pct + '%' }} /></span>}
    </a>
  );
}

// Only the open view is mounted, so at most one view's 3D scenes hold a WebGL context.
export default function App() {
  const view = useHashRoute(VIEWS.map(v => v[0]), 'overview'), View = VIEWS.find(v => v[0] === view)[2];
  useEffect(() => {
    const f = e => { if (typing(e) || e.ctrlKey || e.metaKey || e.altKey) return; const i = '12345'.indexOf(e.key); if (i >= 0) location.hash = VIEWS[i][0]; };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, []);
  useEffect(() => { document.title = 'Peak Memory Map'; }, []);
  return (
    <>
      <a className="skip" href="#main">Skip to content</a>
      <header className="topbar">
        <div className="topbar-in">
          <a className="brand" href="#overview" aria-label="Peak Memory Map, brief">
            <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><rect x="1.5" y="13" width="4.2" height="9.5" rx="1.2" style={{ fill: 'var(--q2)' }} /><rect x="7.2" y="7" width="4.2" height="15.5" rx="1.2" style={{ fill: 'var(--ink)' }} /><rect x="12.9" y="10" width="4.2" height="12.5" rx="1.2" style={{ fill: 'var(--q3)' }} /><rect x="18.6" y="15" width="4.2" height="7.5" rx="1.2" style={{ fill: 'var(--q2)' }} /><line x1="0" x2="24" y1="4.6" y2="4.6" strokeDasharray="2.6 2" style={{ stroke: 'var(--peak)' }} strokeWidth="1.6" /></svg>
            Peak Memory Map
          </a>
          <RunChip />
          <nav className="views" aria-label="Views">
            {VIEWS.map(([id, label], i) => <a key={id} href={'#' + id} aria-current={view === id ? 'page' : undefined} aria-keyshortcuts={String(i + 1)} title={`${label} (key ${i + 1})`}>{label}<span className="k" aria-hidden="true">{i + 1}</span></a>)}
          </nav>
        </div>
      </header>
      <main id="main" tabIndex={-1}><View key={view} /></main>
      <footer className="footer"><Icon name="key" /> Keys: 1 to 5 switch views · arrows step the story · Space pauses a run.</footer>
    </>
  );
}
