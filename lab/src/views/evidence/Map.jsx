// Level 1: the map. What the project asks, one picture of the answer, then every experiment and study as a card in
// four chapters: question, verdict, one-sentence answer, a glance mark. A card opens its detail page (level 2).
import { useEffect } from 'react';
import { Verdict, Icon } from '../../ui.jsx';
import { CHAPTERS, ENTRIES, headline } from './catalog.jsx';
import { rich } from './pieces.jsx';
import ProfileMorph from './ProfileMorph.jsx';

// The card the reader opened last: the map scrolls back to it on return.
export const NAV = { last: null };
const LEGEND = [['measured', 'a check or a measurement; nothing to win or lose'], ['keep', 'an idea that met the rule fixed before its runs'], ['confirmed', 'kept again by a pre-registered test on fresh graphs'],
  ['drop', 'an idea that failed its rule'], ['not scored', 'too few generations to judge, by the protocol'], ['exploratory', 'no rule fixed in advance: a lead, not a result']];

function Card({ e }) {
  return (
    <article className="ev-card" id={'card-' + e.id}>
      <div className="ev-card-top"><span className="eid">{e.tag}</span><Verdict decision={e.status()} small /></div>
      <h3 className="ev-card-q"><a className="stretch" href={'#experiments/' + e.id} onClick={() => { NAV.last = e.id; }}>{e.question}</a></h3>
      <p className="ev-card-a">{rich(e.answer())}</p>
      <div className="ev-card-glance">{e.glance()}</div>
      <span className="ev-card-more" aria-hidden="true">{e.title}<Icon name="fwd" /></span>
    </article>
  );
}

export default function EvidenceMap({ unknown }) {
  const h = headline();
  useEffect(() => {
    if (!NAV.last) return;
    // one frame later: the router scrolls to the top in a hashchange listener that runs after this effect
    const f = requestAnimationFrame(() => {
      const a = document.querySelector(`#card-${NAV.last} a`);
      if (a) { a.closest('.ev-card').scrollIntoView({ block: 'center' }); a.focus({ preventScroll: true }); }
    });
    return () => cancelAnimationFrame(f);
  }, []);
  return (
    <>
      {unknown && <p className="notice" role="status"><Icon name="info" />There is no experiment called “{unknown}”. Here is the map of all of them.</p>}
      <section className="ev-hero" aria-labelledby="ev-title">
        <div className="ev-hero-text">
          <span className="eyebrow">Evidence · every experiment of the thesis, on one page</span>
          <h1 id="ev-title">How little memory can a neural network run in, just by changing the order of its operations?</h1>
          <p className="lede">A network's operations can run in many legal orders, and each order needs a different amount of memory at its busiest moment: the <b>peak</b>. This thesis asks how close search methods get to the smallest possible peak, and which of their ideas really help.</p>
          <p className="ev-define"><b>How methods are scored.</b> 0 is the best order a framework would pick, 1 is the exact optimum; a method's score is the share of that gap it closes, <b>headroom closed</b>. Beyond the reach of the exact solver, 1 is a certified lower bound instead, so scores there understate.</p>
          <dl className="ev-readout">
            <div><dt>graphs</dt><dd>{h.graphs.toLocaleString('en-US')}</dd></div>
            <div><dt>recorded runs</dt><dd>{h.runs.toLocaleString('en-US')}</dd></div>
            <div><dt>ideas tested</dt><dd>{h.ideas}</dd></div>
            <div><dt>follow-up studies</dt><dd>{h.studies}</dd></div>
          </dl>
          <p className="note">{h.pilotGraphs} generated test graphs, {h.nets} real networks and {h.freshGraphs} fresh graphs; runs of E2 to E8 and of the confirmation. Every number on these pages is computed in your browser from the result files.</p>
        </div>
        <ProfileMorph />
      </section>

      <section className="ev-legend" aria-label="What the verdicts mean">
        {LEGEND.map(([d, text]) => <div key={d}><Verdict decision={d} small /><span>{text}</span></div>)}
      </section>

      <div className="ev-board">
        {CHAPTERS.map(ch => (
          <section className="ev-chapter" key={ch.id} aria-labelledby={'ch-' + ch.id}>
            <header><span className="ev-chapter-n">{ch.id}</span><div><h2 className="h3" id={'ch-' + ch.id}>{ch.title}</h2><p>{ch.lede}</p></div></header>
            {ENTRIES.filter(e => e.chapter === ch.id).map(e => <Card key={e.id} e={e} />)}
          </section>
        ))}
      </div>

      <section className="ev-guide" aria-labelledby="guide-t">
        <h2 className="h3" id="guide-t">So which method, when?</h2>
        <ol>
          <li><b>The graph is narrow enough for the exact solver</b> (most layered and cell-based graphs, even at 200 operations): run it, or beam search. Evolution can only match them. <a href="#experiments/e1">E1</a>, <a href="#experiments/e3">E3</a></li>
          <li><b>The graph is beyond the exact wall</b> (wide, randomly wired): a GA with random keys and a random 10-step exact window; add leximax when the budget is tight. <a href="#experiments/e8">E8</a>, <a href="#experiments/lexi">confirmation</a></li>
          <li><b>The peak sits in the stem</b> (GoogLeNet, DARTS): no order helps; choose which chains to fuse together with the order. <a href="#experiments/mem">techniques</a>, <a href="#experiments/fusion">fusion search</a></li>
          <li><b>A static allocator runs the result</b>: polish the order for the arena; the live peak stays optimal. <a href="#experiments/arena">arena</a></li>
        </ol>
        <p className="note">Short on time? Read <a href="#experiments/e1">E1</a>, <a href="#experiments/c3">C3</a>, <a href="#experiments/e8">E8</a> and <a href="#experiments/lexi">the confirmation</a>, in that order.</p>
      </section>

      <div className="next">
        <a className="btn" href="#experiments/tools"><Icon name="budget" />Compare any two methods, or plan the main study</a>
        <a className="btn ghost" href="#notes">Limits, prior work and how to rebuild everything<Icon name="right" /></a>
      </div>
    </>
  );
}
