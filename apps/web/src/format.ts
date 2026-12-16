export const hhmm = (ts: number) => new Date(ts).toLocaleTimeString('mn-MN', { hour: '2-digit', minute: '2-digit', hour12: false });
export function ago(ts: number, now = Date.now()): string {
  const m = Math.max(0, Math.round((now - ts) / 60_000));
  if (m < 1) return 'дөнгөж сая';
  if (m < 60) return `${m} мин`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} цаг`;
  return `${Math.floor(h / 24)} өдөр`;
}
