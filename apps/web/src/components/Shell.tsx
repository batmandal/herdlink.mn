import { Suspense, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, Outlet, useNavigate, useRouterState } from '@tanstack/react-router';
import { MODULES } from '@herdlink/shared';
import { useAuth, useFarmId, useMe, useOverview, useUi } from '../api';
import { useLive } from '../live';
import { hhmm } from '../format';

/* icons: same drawings as the original HerdLink rail */
const P = {
  home: <path d="M4 11.5 12 5l8 6.5V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z" />,
  water: <path d="M12 3.5c3.5 4.2 6 7.4 6 10.5a6 6 0 0 1-12 0c0-3.1 2.5-6.3 6-10.5z" />,
  fence: <path d="M13 2.5 5 13.5h6l-1 8 8-11h-6z" />,
  feed: <><path d="M12 21V7" /><path d="M12 8C9.5 8 8 6.2 8 3.5c2.5 0 4 1.8 4 4.5zm0 0c2.5 0 4-1.8 4-4.5-2.5 0-4 1.8-4 4.5zm0 6.5c-2.5 0-4-1.8-4-4.5 2.5 0 4 1.8 4 4.5zm0 0c2.5 0 4-1.8 4-4.5-2.5 0-4 1.8-4 4.5z" /></>,
  registry: <><path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1.5 1.5 0 0 1 0 2.1l-6.3 6.3a1.5 1.5 0 0 1-2.1 0z" /><circle cx="8" cy="8" r="1.6" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" /></>,
  moon: <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="M16 16l4.5 4.5" /></>,
};
export const Ico = ({ k }: { k: keyof typeof P }) => <svg viewBox="0 0 24 24" aria-hidden="true">{P[k]}</svg>;

export const LOGO = 'M20 4c-3 5-3 9 0 13 3-4 3-8 0-13zM36 20c-5-3-9-3-13 0 4 3 8 3 13 0zM20 36c3-5 3-9 0-13-3 4-3 8 0 13zM4 20c5 3 9 3 13 0-4-3-8-3-13 0zM8.7 8.7c1.4 5.6 4.2 8.4 8.5 8.5-.1-4.3-2.9-7.1-8.5-8.5zM31.3 8.7c-5.6 1.4-8.4 4.2-8.5 8.5 4.3-.1 7.1-2.9 8.5-8.5zM31.3 31.3c-1.4-5.6-4.2-8.4-8.5-8.5.1 4.3 2.9 7.1 8.5 8.5zM8.7 31.3c5.6-1.4 8.4-4.2 8.5-8.5-4.3.1-7.1 2.9-8.5 8.5z';
const QR = <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="2.5" y="2.5" width="5.5" height="5.5" /><rect x="12" y="2.5" width="5.5" height="5.5" /><rect x="2.5" y="12" width="5.5" height="5.5" /><path d="M12 12h2.5v2.5H12zM15 15h2.5v2.5H15z" /></svg>;
const WARN = <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.5 15 14H1z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" /><path d="M8 6v3.6M8 11.4v.2" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /></svg>;

type NavItem = { to: string; label: string; icon: keyof typeof P; module?: string };
const MODULE_NAV: Record<string, NavItem> = {
  water: { to: '/m/water', label: MODULES.water.name, icon: 'water', module: 'water' },
  fence: { to: '/m/fence', label: MODULES.fence.name, icon: 'fence', module: 'fence' },
  feed: { to: '/m/feed', label: MODULES.feed.name, icon: 'feed', module: 'feed' },
  registry: { to: '/animals', label: MODULES.registry.name, icon: 'registry', module: 'registry' },
};
const TITLES: [RegExp, string][] = [[/^\/animals/, 'Малын бүртгэл'], [/^\/m\/water/, 'Усны сав'], [/^\/m\/fence/, 'Цахилгаан хашаа'], [/^\/m\/feed/, 'Өвс тэжээл'], [/^\/settings/, 'Тохиргоо']];

function useTheme() {
  const theme = useUi((s) => s.theme);
  const setTheme = useUi((s) => s.setTheme);
  const dark = theme ? theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; }, [dark]);
  return { dark, toggle: () => setTheme(dark ? 'light' : 'dark') };
}

export function Shell() {
  const me = useMe().data;
  const farmId = useFarmId();
  const ov = useOverview(farmId).data;
  const online = useUi((s) => s.online);
  const path = useRouterState({ select: (s) => s.location.pathname });
  const nav = useNavigate();
  const { dark, toggle } = useTheme();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30_000); return () => clearInterval(t); }, []);
  useLive(farmId);

  const title = TITLES.find(([re]) => re.test(path))?.[1] ?? 'HerdLink';
  const farm = me?.farms.find((f) => f.id === farmId);
  const open = (ov?.alerts ?? []).filter((a) => !a.ackedAt);
  const top = [...open].sort((a, b) => (a.level === b.level ? a.startedAt - b.startedAt : a.level === 'alarm' ? -1 : 1))[0];
  const modLevel = (m: string) => open.some((a) => a.module === m && a.level === 'alarm') ? 'alarm' : open.some((a) => a.module === m) ? 'warn' : null;
  const mods = (['water', 'fence', 'feed', 'registry'] as const).filter((m) => ov?.modules.includes(m)).map((m) => MODULE_NAV[m]!);

  const search = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const q = String(new FormData(e.currentTarget).get('q') ?? '').trim();
    nav({ to: '/animals', search: { q } });
  };

  return (
    <div className="app">
      <header className="appbar">
        <Link to="/" className="ab-logo" aria-label="HerdLink"><svg viewBox="0 0 40 40" aria-hidden="true"><path d={LOGO} /></svg></Link>
        <div className="ab-t">
          {title !== 'HerdLink' && farm && <small>{farm.name}</small>}
          <h1>{title}</h1>
        </div>
        <div className="ab-r">
          <Link to="/animals" className="ab-ic msb" aria-label="Мал хайх"><Ico k="search" /></Link>
          <form className="srch" role="search" onSubmit={search}>
            <input name="q" type="search" placeholder="Мал хайх: ээмэг, дугаар, нэр" aria-label="Мал хайх" autoComplete="off" />
            <button className="qr" aria-label="Хайх">{QR}</button>
          </form>
          <div className="weather">
            <span className="wx">
              <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><circle cx="13" cy="13" r="6" fill="#E6A93A" /><path d="M10 26h15a5 5 0 0 0 0-10 7 7 0 0 0-13.4 2A4 4 0 0 0 10 26z" fill="#C9D3D8" /></svg>
              <span className="d"><strong>{hhmm(now)}</strong><span>{farm?.name ?? ''}</span></span>
            </span>
            {top && (
              <Link to="/" className={`alert ${top.level}`}>{WARN}<span>{top.title}</span></Link>
            )}
          </div>
          <button className="ab-ic" onClick={toggle} aria-label="Өдөр, шөнийн горим солих" title={dark ? 'Өдрийн горим' : 'Шөнийн горим'}>
            <Ico k={dark ? 'sun' : 'moon'} />
          </button>
          <UserMenu name={me?.name ?? ''} phone={me?.phone ?? ''} />
        </div>
      </header>

      {!online && <div className="offline" role="status">Холболт тасарлаа. Харагдаж буй мэдээлэл хуучин байж магадгүй.</div>}

      <nav className="rail" aria-label="Үндсэн цэс">
        <RailItem item={{ to: '/', label: 'Нүүр', icon: 'home' }} exact level={open.length ? (open.some((a) => a.level === 'alarm') ? 'alarm' : 'warn') : null} />
        {mods.length > 0 && <span className="sep" />}
        {mods.map((m) => <RailItem key={m.to} item={m} level={modLevel(m.module!)} />)}
      </nav>

      <main className="main">
        <Suspense fallback={<p className="muted pad">Ачаалж байна…</p>}><Outlet /></Suspense>
      </main>
    </div>
  );
}

function RailItem({ item, exact, level }: { item: NavItem; exact?: boolean; level: string | null }) {
  return (
    <Link to={item.to} className="ri" activeOptions={{ exact: !!exact }} aria-label={item.label} data-tip={item.label}>
      <Ico k={item.icon} />
      {level && <i className={`sd ${level}`} aria-hidden="true" />}
      <span className="tip" aria-hidden="true">{item.label}</span>
    </Link>
  );
}

function UserMenu({ name, phone }: { name: string; phone: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const { logout } = useAuth();
  const nav = useNavigate();
  useEffect(() => {
    if (!open) return;
    const off = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    addEventListener('mousedown', off); addEventListener('keydown', esc);
    return () => { removeEventListener('mousedown', off); removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div className="uwrap" ref={ref}>
      <button className="ubtn" aria-haspopup="true" aria-expanded={open} aria-label="Хэрэглэгч ба тохиргоо" onClick={() => setOpen((v) => !v)}>
        {name.slice(0, 1).toUpperCase()}
      </button>
      {open && (
        <div className="umenu" role="menu">
          <div className="um-h"><b>{name}</b><small>{phone}</small></div>
          <Link to="/settings" role="menuitem" onClick={() => setOpen(false)}>Тохиргоо</Link>
          <button role="menuitem" onClick={() => logout.mutate(undefined, { onSuccess: () => nav({ to: '/login' }) })}>Гарах</button>
        </div>
      )}
    </div>
  );
}
