// The Evidence view (#experiments): the map of every experiment and study, or one of them (#experiments/<id>).
// An address that names no entry falls back to the map and says so.
import { useHashSub } from '../ui.jsx';
import { entryById } from './evidence/catalog.jsx';
import EvidenceMap from './evidence/Map.jsx';
import Detail, { Tools } from './evidence/Detail.jsx';

export default function Evidence() {
  const sub = useHashSub(), entry = entryById(sub);
  if (sub === 'tools') return <Tools />;
  return entry ? <Detail key={entry.id} entry={entry} /> : <EvidenceMap key={sub} unknown={sub || null} />;
}
