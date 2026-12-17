import { useEffect, useState, useSyncExternalStore, type FormEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { api } from '../api';
import type { DialogOpts } from './mount';

/* gateway pairing and adding a helper, in the original dialog look (.hl-ov / .hl-box in legacy.css) */
type Open = (DialogOpts & { kind: 'pair' | 'invite' }) | null;
let current: Open = null;
const subs = new Set<() => void>();
export const openDialog = (d: Open) => { current = d; subs.forEach((f) => f()); };
const useCurrent = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => current);

export function Dialogs() {
  const d = useCurrent();
  useEffect(() => {
    if (!d) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') openDialog(null); };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [d]);
  if (!d) return null;
  return (
    <div className="hl-ov" onClick={(e) => { if (e.target === e.currentTarget) openDialog(null); }}>
      <div className="hl-box" role="dialog" aria-modal="true">
        {d.kind === 'pair' ? <Pair {...d} /> : <Invite {...d} />}
      </div>
    </div>
  );
}

function Pair({ farmId, onDone }: DialogOpts) {
  const m = useMutation({ mutationFn: () => api<{ token: string }>(`/farms/${farmId}/devices`, { method: 'POST', body: { name: 'Gateway' } }) });
  useEffect(() => { m.mutate(); }, []); // one token per opening
  return (
    <>
      <h3>Gateway холбох түлхүүр</h3>
      <p>Энэ түлхүүрийг хот айлын gateway-д оруулна. <b>Дахин харагдахгүй</b> тул одоо хуулж аваарай.</p>
      {m.isPending && <p>Үүсгэж байна…</p>}
      {m.error && <p className="hl-err">{m.error.message}</p>}
      {m.data && <code>{m.data.token}</code>}
      <div className="hl-act">
        {m.data && <button className="pri" onClick={() => navigator.clipboard.writeText(m.data.token).then(() => onDone('Хууллаа'))}>Хуулах</button>}
        <button onClick={() => openDialog(null)}>Хаах</button>
      </div>
    </>
  );
}

function Invite({ farmId, onDone }: DialogOpts) {
  const [f, setF] = useState({ name: '', phone: '', password: '' });
  const m = useMutation({
    mutationFn: () => api(`/farms/${farmId}/members`, { method: 'POST', body: f }),
    onSuccess: () => { openDialog(null); onDone('Туслах нэмэгдлээ'); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); m.mutate(); };
  const field = (k: keyof typeof f) => ({ value: f[k], onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }), required: true });
  return (
    <>
      <h3>Туслах нэмэх</h3>
      <p>Туслах малчин утасны дугаар, түр нууц үгээрээ нэвтэрнэ.</p>
      <form onSubmit={submit}>
        <label>Нэр<input {...field('name')} /></label>
        <label>Утасны дугаар<input inputMode="tel" {...field('phone')} /></label>
        <label>Түр нууц үг<input minLength={8} {...field('password')} /></label>
        {m.error && <p className="hl-err">{m.error.message}</p>}
        <div className="hl-act">
          <button className="pri" disabled={m.isPending}>Нэмэх</button>
          <button type="button" onClick={() => openDialog(null)}>Болих</button>
        </div>
      </form>
    </>
  );
}
