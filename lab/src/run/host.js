// The message protocol between the page and a running session. The same host runs inside a Web Worker (worker.js)
// or, where the page may not start workers, on the main thread in shorter slices (RunContext.jsx).
// page -> host: start {spec, paused} | set {method, param, value} | add {method} | remove {key} | seeds {n} | budget {budget}
//               notes {notes} | pause | resume | clear | export {id} | ping
// host -> page: snapshot {snap, paused} | export {id, session} | error {message} | pong
import { createSession } from '../core/engine.js';

export function makeHost(send, sliceMs) {
  let s = null, paused = false, timer = 0, last = 0, sid = 0;  // sid: which session this is (a new start is a new session)
  const post = () => { send({ type: 'snapshot', snap: s ? s.snapshot() : null, paused, sid }); last = Date.now(); };
  function loop() {
    timer = 0;
    if (!s || paused) return;
    const more = s.slice(sliceMs);
    if (!more || Date.now() - last > 100) post();  // about ten frames a second, well inside the 400 ms Doherty threshold
    if (more) timer = setTimeout(loop, 0);
  }
  const kick = () => { if (!timer && s && !paused && s.active()) timer = setTimeout(loop, 0); };
  return function onMessage(m) {
    try {
      switch (m.type) {
        case 'ping': send({ type: 'pong' }); return;
        case 'start': s = createSession(m.spec); paused = !!m.paused; sid++; break;
        case 'set': s && s.set(m.method, m.param, m.value); break;
        case 'add': s && s.add(m.method); break;
        case 'remove': s && s.remove(m.key); break;
        case 'seeds': s && s.setSeeds(m.n); break;
        case 'budget': s && s.setBudget(m.budget); break;
        case 'notes': if (s) s.notes = m.notes; return;
        case 'pause': paused = true; break;
        case 'resume': paused = false; break;
        case 'clear': s = null; paused = false; break;
        case 'export': send({ type: 'export', id: m.id, session: s ? s.export(true) : null }); return;
        default: throw new Error('unknown message ' + m.type);
      }
      post();
      kick();
    } catch (e) {
      send({ type: 'error', message: e.message });
      post();
    }
  };
}
