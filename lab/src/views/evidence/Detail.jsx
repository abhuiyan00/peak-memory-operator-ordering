// Level 2: one experiment or study. The header answers it (question, verdict, one sentence); the body shows how the
// idea works, what happened and how sure we are; the tail is the same everywhere: run it yourself, where the numbers
// come from, what could make it wrong. Arrow keys step to the neighbouring entry, Escape returns to the map.
import { useEffect, useRef, useState } from 'react';
import { Verdict, Icon, CopyButton } from '../../ui.jsx';
import { FULL } from '../../data.js';
import { CHAPTERS, neighbours } from './catalog.jsx';
import { Section, Caveats, BudgetBar, Compare, Planner, rich, BUDGET } from './pieces.jsx';
import { Replicate } from './Replicate.jsx';
import { NAV } from './Map.jsx';

const typing = e => { const t = e.target; return t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)); };
function useEntryKeys(prev, next) {
  useEffect(() => {
    const f = e => {
      if (typing(e) || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      if (e.key === 'Escape') location.hash = 'experiments';
      else if (e.target !== document.body && e.target.scrollWidth > e.target.clientWidth) return;  // a focused box that scrolls sideways keeps its arrow keys
      else if (e.key === 'ArrowLeft' && prev) location.hash = 'experiments/' + prev.id;
      else if (e.key === 'ArrowRight' && next) location.hash = 'experiments/' + next.id;
    };
    addEventListener('keydown', f);
    return () => removeEventListener('keydown', f);
  }, [prev, next]);
}
function Commands({ list }) {
  return (
    <div className="cmds">
      {list.map(([label, cmd]) => <Cmd key={cmd} label={label} cmd={cmd} />)}
    </div>
  );
}
function Cmd({ label, cmd }) {
  const ref = useRef(null);
  return <div className="cmd"><div className="row" style={{ justifyContent: 'space-between' }}><span className="lab">{label}</span><CopyButton text={cmd} targetRef={ref} /></div><pre tabIndex={0} aria-label={`Command: ${label}`}><code ref={ref}>{cmd}</code></pre></div>;
}
const PrevNext = ({ prev, next }) => (
  <nav className="ev-prevnext" aria-label="Neighbouring experiments">
    {prev ? <a className="btn ghost" href={'#experiments/' + prev.id} rel="prev"><Icon name="back" /><span><small>{prev.tag}</small>{prev.title}</span></a> : <span />}
    {next ? <a className="btn ghost" href={'#experiments/' + next.id} rel="next"><span><small>{next.tag}</small>{next.title}</span><Icon name="fwd" /></a> : <span />}
  </nav>
);

export default function Detail({ entry }) {
  const [k, setK] = useState(FULL), [prev, next] = neighbours(entry.id), h1 = useRef(null), Body = entry.Body, ch = CHAPTERS.find(c => c.id === entry.chapter);
  useEntryKeys(prev, next);
  useEffect(() => { NAV.last = entry.id; if (h1.current) h1.current.focus({ preventScroll: true }); }, []);
  return (
    <article className="ev-detail" aria-labelledby="ev-q">
      <nav className="ev-crumbs" aria-label="Where you are">
        <a href="#experiments"><Icon name="back" />All experiments</a>
        <span className="muted">Chapter {ch.id}: {ch.title}</span>
        <span className="ev-crumbs-keys muted" aria-hidden="true">← → step · Esc map</span>
      </nav>
      <header className="view-head ev-head">
        <div className="row"><span className="eid">{entry.tag}</span><Verdict decision={entry.status()} /><span className="muted">{entry.title}</span></div>
        <h1 id="ev-q" ref={h1} tabIndex={-1}>{entry.question}</h1>
        <p className="lede">{rich(entry.answer())}</p>
      </header>
      <Body k={k} setK={setK} />
      {(entry.replicate || entry.headless) && <Section id="run" title={entry.replicate ? 'Run it yourself, here' : 'Run it yourself'} kicker="Replication">
        {entry.replicate && <Replicate id={entry.id} {...entry.replicate} />}
        {entry.replicate && entry.headless && <p className="lab">Or on your machine:</p>}
        {!entry.replicate && <p>{entry.runNote || 'This one needs the C++ build or Python, so the page cannot run it. The commands below reproduce the files this page reads.'}</p>}
        {entry.headless && <Commands list={entry.headless} />}
      </Section>}
      <Section id="sources" title="Numbers and sources" kicker="Where every number comes from">
        <p>Every number on this page is computed in your browser from these files of the project. Result files of the pilot (results/) reach the page through the lab's data build, which first checks them against results/SHA256SUMS; study files are bundled as they are.</p>
        <ul className="sources">{entry.sources.map(s => <li key={s} className="mono">{s}</li>)}</ul>
      </Section>
      <Caveats items={entry.caveats} />
      <PrevNext prev={prev} next={next} />
    </article>
  );
}

// The two tools of the first Evidence view: any pair of methods graph by graph, and the sample size of the main study.
export function Tools() {
  const [k, setK] = useState(FULL);
  return (
    <article className="ev-detail">
      <nav className="ev-crumbs" aria-label="Where you are"><a href="#experiments"><Icon name="back" />All experiments</a></nav>
      <header className="view-head ev-head"><span className="eyebrow">Tools</span><h1 tabIndex={-1}>Compare any two methods, and plan the main study</h1>
        <p className="lede">Both read the recorded pilot runs. Slide the budget to ask how things stood earlier in each run.</p></header>
      <div className="controls ev-controls sticky"><BudgetBar id="tools-budget" k={k} setK={setK} evals={BUDGET[50]} /></div>
      <Compare k={k} />
      <Planner k={k} />
    </article>
  );
}
