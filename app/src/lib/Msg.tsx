import type { Messaggio } from './tipi';

export function Msg({ m }: { m: Messaggio | null }) {
  if (!m) return null;
  return <div className={'msg ' + (m.e ? 'er' : 'ok')} role={m.e ? 'alert' : 'status'}>{m.t}</div>;
}
