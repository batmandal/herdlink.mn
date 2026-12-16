import { Suspense } from 'react';
import { Link, Outlet } from '@tanstack/react-router';
import { useFarmId, useMe, useOverview, useUi } from '../api';
import { useLive } from '../live';

const I = {
  home: 'M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z',
  tag: 'M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9zM7.5 7.5h.01',
  drop: 'M12 3.5s6 6.4 6 10.5a6 6 0 0 1-12 0c0-4.1 6-10.5 6-10.5z',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 13a7.5 7.5 0 0 0 0-2l2-1.6-2-3.4-2.4 1a7.6 7.6 0 0 0-1.7-1L15 3.5h-4L10.6 6a7.6 7.6 0 0 0-1.7 1l-2.4-1-2 3.4 2 1.6a7.5 7.5 0 0 0 0 2l-2 1.6 2 3.4 2.4-1a7.6 7.6 0 0 0 1.7 1l.4 2.5h4l.4-2.5a7.6 7.6 0 0 0 1.7-1l2.4 1 2-3.4z',
};
export const Icon = ({ d }: { d: string }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" className="ico"><path d={d} /></svg>
);

export function Shell() {
  const me = useMe().data;
  const farmId = useFarmId();
  const ov = useOverview(farmId).data;
  const online = useUi((s) => s.online);
  useLive(farmId);
  const open = ov?.alerts.filter((a) => !a.ackedAt).length ?? 0;
  const hasWater = ov?.modules.includes('water');
  const nav = [
    { to: '/', label: 'Нүүр', d: I.home, badge: open },
    { to: '/animals', label: 'Мал', d: I.tag },
    ...(hasWater ? [{ to: '/water', label: 'Ус', d: I.drop }] : []),
    { to: '/settings', label: 'Тохиргоо', d: I.gear },
  ] as const;

  return (
    <div className="app">
      <header className="top">
        <Link to="/" className="brand"><img src="/icon.svg" alt="" width={30} height={30} /><b>HerdLink</b></Link>
        <span className="farm">{me?.farms.find((f) => f.id === farmId)?.name}</span>
      </header>
      {!online && <div className="offline" role="status">Холболт тасарлаа. Харагдаж буй мэдээлэл хуучин байж магадгүй.</div>}
      <nav className="nav" aria-label="Үндсэн цэс">
        {nav.map((n) => (
          <Link key={n.to} to={n.to} className="nv" activeOptions={{ exact: n.to === '/' }}>
            <Icon d={n.d} /><span>{n.label}</span>
            {'badge' in n && n.badge > 0 && <i className="badge">{n.badge}</i>}
          </Link>
        ))}
      </nav>
      <main className="main">
        <Suspense fallback={<p className="muted pad">Ачаалж байна…</p>}><Outlet /></Suspense>
      </main>
    </div>
  );
}
