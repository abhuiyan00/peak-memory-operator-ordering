// Runs sessions off the main thread, so dragging a slider stays instant while a race is running.
import { makeHost } from './host.js';

const onMessage = makeHost(m => self.postMessage(m), 40);
self.onmessage = e => onMessage(e.data);
