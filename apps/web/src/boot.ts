/* Runs before the HerdLink screens (public/legacy/app.js): loads the signed-in user's farm, and serves module pages
   together with their farm data when a module is opened. */
import { STORE_MODULES, type Me, type Overview, type Thresholds, type Animal, type RegistryAnimal, type GpsCollar, type Camera, type CameraEvent, type ModData } from '@herdlink/shared';
import { api, queryClient } from './api';

type Boot = { me: Me; farm: Me['farms'][number]; ov: Overview; th: Thresholds; animals: Animal[] };
declare global {
  interface Window {
    HL_BOOT_P: Promise<Boot | null>;
    HL_MOD: (id: string) => Promise<string>;
    HL_MODDATA: Record<string, unknown>;
  }
}

const farmQ = <T,>(farmId: string, key: string, path: string) =>
  queryClient.fetchQuery({ queryKey: [farmId, key], queryFn: () => api<T>(`/farms/${farmId}${path}`) });

window.HL_BOOT_P = (async () => {
  const me = await queryClient.fetchQuery({ queryKey: ['me'], queryFn: () => api<Me>('/me') });
  let farm = me.farms[0];
  try { const want = localStorage.getItem('hl-farm'); farm = me.farms.find((f) => f.id === want) ?? farm; } catch { /* private mode */ }
  if (!farm) throw new Error('Аж ахуй олдсонгүй');
  const [ov, th, animals] = await Promise.all([
    farmQ<Overview>(farm.id, 'overview', '/overview'),
    farmQ<Thresholds>(farm.id, 'thresholds', '/thresholds'),
    farmQ<Animal[]>(farm.id, 'animals', '/animals'),
  ]);
  // React (dialogs) loads after the screens are up, it is not needed for the first paint
  void import('./islands/mount').then((m) => m.mountIslands());
  return { me, farm, ov, th, animals };
})();

/* farm data each module page reads as window.HL_DATA (the page falls back to its sample data without it) */
const SPECIES_KEY: Record<string, string> = { хонь: 'sheep', ямаа: 'goat', үхэр: 'cattle', адуу: 'horse', тэмээ: 'camel' };
const MOD_DATA: Record<string, (farmId: string) => Promise<unknown>> = {
  // always fresh: the page edits the registry
  registry: async (f) => ({
    farmId: f,
    animals: (await queryClient.fetchQuery({ queryKey: [f, 'registry'], queryFn: () => api<RegistryAnimal[]>(`/farms/${f}/registry`), staleTime: 0 }))
      .map((a) => ({ ...a, sp: SPECIES_KEY[a.species] ?? 'sheep' })),
  }),
  gps: async (f) => {
    const collars = await farmQ<GpsCollar[]>(f, 'gps', '/gps');
    return { collars };
  },
  camera: (f) => farmQ<{ cameras: Camera[]; events: CameraEvent[] }>(f, 'cameras', '/cameras'),
};
/* every module page: who is looking, the herd size, and the page's own store (always fresh: pages edit it) */
async function common(boot: Boot, id: string) {
  const f = boot.farm.id;
  const store = (STORE_MODULES as readonly string[]).includes(id)
    ? await queryClient.fetchQuery({ queryKey: [f, 'mod', id], queryFn: () => api<ModData>(`/farms/${f}/mod/${id}${id === 'env' ? '?hours=168' : ''}`), staleTime: 0 })
    : null;
  const herd = await farmQ<RegistryAnimal[]>(f, 'registry', '/registry');
  const heads: Record<string, number> = {};
  for (const a of herd) if (a.exitAt == null) { const k = SPECIES_KEY[a.species] ?? a.species; heads[k] = (heads[k] ?? 0) + 1; }
  return { farmId: f, farmName: boot.farm.name, role: boot.farm.role, user: boot.me.name, heads, store };
}
window.HL_MODDATA = {};
/* the registry page saved something: drop cached farm data that depends on it */
addEventListener('message', (e) => {
  const m = (e.data as { hl?: string } | null)?.hl;
  if (m !== 'registry-changed' && m !== 'mod-changed') return;
  void window.HL_BOOT_P.then((b) => { if (b) void queryClient.invalidateQueries({ queryKey: [b.farm.id] }); });
});
const pages = new Map<string, Promise<string>>();
window.HL_MOD = async (id) => {
  if (!pages.has(id)) pages.set(id, fetch(`/mod/${id}.html`).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.text(); }));
  const boot = await window.HL_BOOT_P;
  const [html, own, base] = await Promise.all([
    pages.get(id)!,
    boot && MOD_DATA[id] ? MOD_DATA[id](boot.farm.id) : null,
    boot ? common(boot, id) : null,
  ]);
  window.HL_MODDATA[id] = base ? { ...base, ...(own as object | null) } : null;
  return html;
};
