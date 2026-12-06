// One live session for the whole page: it keeps running while the reader moves between views, and the top bar
// shows its state everywhere (visibility of system status). The engine runs in a Web Worker; where the page may not
// start one (a strict sandbox, or no Worker at all), the very same host runs on the main thread in short slices.
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import EngineWorker from './worker.js?worker&inline';
import { makeHost } from './host.js';

const Ctx = createContext(null);

export function RunProvider({ children }) {
  const [state, setState] = useState({ snap: null, paused: false, sid: 0, error: null, thread: 'starting' });
  const ref = useRef({ post: null, queue: [], waiters: new Map(), id: 0 });
  useEffect(() => {
    const r = ref.current;
    let worker = null, settled = false, timer = 0;
    const receive = m => {
      if (m.type === 'snapshot') setState(s => ({ ...s, snap: m.snap, paused: m.paused, sid: m.sid }));
      else if (m.type === 'error') setState(s => ({ ...s, error: m.message }));
      else if (m.type === 'export') { const w = r.waiters.get(m.id); if (w) { r.waiters.delete(m.id); w(m.session); } }
    };
    const flush = thread => { setState(s => ({ ...s, thread })); const q = r.queue; r.queue = []; q.forEach(m => r.post(m)); };
    const useMain = () => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      if (worker) worker.terminate();
      const host = makeHost(m => setTimeout(() => receive(m), 0), 12);  // replies arrive later, as from a worker
      r.post = m => host(m);
      flush('main');
    };
    try {
      if (typeof Worker === 'undefined') throw new Error('no Worker');
      worker = new EngineWorker();
      worker.onmessage = e => {
        if (e.data.type === 'pong' && !settled) { settled = true; clearTimeout(timer); r.post = m => worker.postMessage(m); flush('worker'); return; }
        receive(e.data);
      };
      worker.onerror = useMain;
      worker.postMessage({ type: 'ping' });
      timer = setTimeout(useMain, 2500);  // no answer: the sandbox swallowed the worker
    } catch { useMain(); }
    return () => { clearTimeout(timer); if (worker) worker.terminate(); r.post = null; };
  }, []);
  const api = useMemo(() => {
    const r = ref.current, send = m => (r.post ? r.post(m) : r.queue.push(m));
    return {
      start: (spec, paused = false) => send({ type: 'start', spec, paused }),
      set: (method, param, value) => send({ type: 'set', method, param, value }),
      add: method => send({ type: 'add', method }),
      remove: key => send({ type: 'remove', key }),
      seeds: n => send({ type: 'seeds', n }),
      budget: budget => send({ type: 'budget', budget }),
      notes: notes => send({ type: 'notes', notes }),
      pause: () => send({ type: 'pause' }),
      resume: () => send({ type: 'resume' }),
      clear: () => send({ type: 'clear' }),
      exportSession: () => new Promise(res => { const id = ++r.id; r.waiters.set(id, res); send({ type: 'export', id }); }),
      dismiss: () => setState(s => ({ ...s, error: null })),
    };
  }, []);
  const value = useMemo(() => ({ ...state, ...api }), [state, api]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useRun = () => useContext(Ctx);
