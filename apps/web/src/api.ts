import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  Animal, AnimalInput, Command, CommandKind, LoginInput, Me, Member, Metric, Overview, RegisterInput, Thresholds,
} from '@herdlink/shared';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

export async function api<T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> {
  const res = await fetch(`/api${path}`, {
    method: init?.method ?? 'GET',
    credentials: 'same-origin',
    headers: init?.method && init.method !== 'GET' ? { 'content-type': 'application/json' } : undefined,
    body: init?.body !== undefined ? JSON.stringify(init.body) : init?.method && init.method !== 'GET' ? '{}' : undefined,
  }).catch(() => { throw new ApiError(0, 'Сүлжээнд холбогдож чадсангүй'); });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, (data as { error?: string }).error ?? 'Алдаа гарлаа');
  return data as T;
}

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: (n, e) => !(e instanceof ApiError && e.status >= 400 && e.status < 500) && n < 2 },
  },
});

/* ---------- UI state ---------- */
type Ui = {
  farmId: string | null; setFarm: (id: string | null) => void;
  online: boolean; setOnline: (v: boolean) => void;
  theme: 'light' | 'dark' | null; setTheme: (t: 'light' | 'dark') => void;
};
export const useUi = create<Ui>()(persist(
  (set) => ({
    farmId: null, setFarm: (farmId) => set({ farmId }),
    online: true, setOnline: (online) => set({ online }),
    theme: null, setTheme: (theme) => set({ theme }),
  }),
  { name: 'herdlink-ui', partialize: (s) => ({ farmId: s.farmId, theme: s.theme }) },
));

export type OverviewRes = Overview & { pending: Command[] };

/* ---------- queries ---------- */
export const meQuery = { queryKey: ['me'], queryFn: () => api<Me>('/me'), staleTime: 5 * 60_000 };
export const useMe = () => useQuery(meQuery);

export function useFarmId(): string {
  const me = useMe().data;
  const chosen = useUi((s) => s.farmId);
  const farm = me?.farms.find((f) => f.id === chosen) ?? me?.farms[0];
  return farm?.id ?? '';
}

export const useOverview = (farmId: string) =>
  useQuery({ queryKey: ['overview', farmId], queryFn: () => api<OverviewRes>(`/farms/${farmId}/overview`), enabled: !!farmId });

export const useAnimals = (farmId: string, q: string) =>
  useQuery({ queryKey: ['animals', farmId, q], queryFn: () => api<Animal[]>(`/farms/${farmId}/animals?q=${encodeURIComponent(q)}`), enabled: !!farmId });

export const useReadings = (farmId: string, metric: Metric, hours = 24) =>
  useQuery({ queryKey: ['readings', farmId, metric, hours], queryFn: () => api<{ ts: number; value: number }[]>(`/farms/${farmId}/readings?metric=${metric}&hours=${hours}`), enabled: !!farmId, refetchInterval: 60_000 });

export const useThresholds = (farmId: string) =>
  useQuery({ queryKey: ['thresholds', farmId], queryFn: () => api<Required<Thresholds>>(`/farms/${farmId}/thresholds`), enabled: !!farmId });

export const useDevices = (farmId: string, enabled: boolean) =>
  useQuery({ queryKey: ['devices', farmId], queryFn: () => api<{ id: string; name: string; lastSeen: number | null; createdAt: number }[]>(`/farms/${farmId}/devices`), enabled: !!farmId && enabled });

/* ---------- mutations ---------- */
export function useAuth() {
  const qc = useQueryClient();
  const onDone = (me: Me) => { qc.clear(); qc.setQueryData(['me'], me); };
  return {
    login: useMutation({ mutationFn: (b: LoginInput) => api<Me>('/auth/login', { method: 'POST', body: b }), onSuccess: onDone }),
    register: useMutation({ mutationFn: (b: RegisterInput) => api<Me>('/auth/register', { method: 'POST', body: b }), onSuccess: onDone }),
    logout: useMutation({ mutationFn: () => api('/auth/logout', { method: 'POST' }), onSuccess: () => qc.clear() }),
  };
}

export function useFarmMutations(farmId: string) {
  const qc = useQueryClient();
  const refresh = (...keys: string[]) => () => keys.forEach((k) => qc.invalidateQueries({ queryKey: [k, farmId] }));
  return {
    patchAlert: useMutation({
      mutationFn: (v: { id: string; ack?: boolean; assignTo?: string | null }) => api(`/farms/${farmId}/alerts/${v.id}`, { method: 'PATCH', body: { ack: v.ack, assignTo: v.assignTo } }),
      onSuccess: refresh('overview'),
    }),
    command: useMutation({
      mutationFn: (kind: CommandKind) => api<Command>(`/farms/${farmId}/commands`, { method: 'POST', body: { kind } }),
      onSuccess: refresh('overview'),
    }),
    addAnimal: useMutation({ mutationFn: (b: AnimalInput) => api<Animal>(`/farms/${farmId}/animals`, { method: 'POST', body: b }), onSuccess: refresh('animals', 'overview') }),
    deleteAnimal: useMutation({ mutationFn: (id: string) => api(`/farms/${farmId}/animals/${id}`, { method: 'DELETE' }), onSuccess: refresh('animals', 'overview') }),
    addMember: useMutation({ mutationFn: (b: { name: string; phone: string; password: string }) => api<Member[]>(`/farms/${farmId}/members`, { method: 'POST', body: b }), onSuccess: refresh('overview') }),
    removeMember: useMutation({ mutationFn: (uid: string) => api(`/farms/${farmId}/members/${uid}`, { method: 'DELETE' }), onSuccess: refresh('overview') }),
    saveThresholds: useMutation({ mutationFn: (b: Thresholds) => api(`/farms/${farmId}/thresholds`, { method: 'PUT', body: b }), onSuccess: refresh('thresholds', 'overview') }),
    addDevice: useMutation({ mutationFn: (name: string) => api<{ id: string; token: string }>(`/farms/${farmId}/devices`, { method: 'POST', body: { name } }), onSuccess: refresh('devices') }),
    removeDevice: useMutation({ mutationFn: (id: string) => api(`/farms/${farmId}/devices/${id}`, { method: 'DELETE' }), onSuccess: refresh('devices') }),
  };
}
