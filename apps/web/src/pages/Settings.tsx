import { useState, type FormEvent } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { METRICS, type Metric, type Thresholds } from '@herdlink/shared';
import { useAuth, useDevices, useFarmId, useFarmMutations, useMe, useOverview, useThresholds } from '../api';
import { ago } from '../format';

export default function Settings() {
  const farmId = useFarmId();
  const ov = useOverview(farmId).data;
  const owner = ov?.role === 'owner';
  const { logout } = useAuth();
  const nav = useNavigate();
  const me = useMe().data;
  return (
    <div className="page">
      <div className="head"><h1>Тохиргоо</h1></div>
      {owner && <Members farmId={farmId} />}
      {owner && <ThresholdsForm farmId={farmId} />}
      {owner && <Devices farmId={farmId} />}
      <section className="panel">
        <h2>Бүртгэл</h2>
        <p>{me?.name} · {me?.phone} · {owner ? 'Эзэн' : 'Туслах'}</p>
        <button className="btn" onClick={() => logout.mutate(undefined, { onSuccess: () => nav({ to: '/login' }) })}>Гарах</button>
      </section>
    </div>
  );
}

function Members({ farmId }: { farmId: string }) {
  const ov = useOverview(farmId).data;
  const mut = useFarmMutations(farmId);
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form);
    mut.addMember.mutate({ name: String(f.get('name')), phone: String(f.get('phone')), password: String(f.get('password')) }, { onSuccess: () => form.reset() });
  };
  return (
    <section className="panel">
      <h2>Гишүүд</h2>
      <ul className="list">
        {ov?.members.map((m) => (
          <li key={m.id}><b>{m.name}</b><span className="muted">{m.phone} · {m.role === 'owner' ? 'Эзэн' : 'Туслах'}</span>
            {m.role === 'helper' && <button className="btn link sm" onClick={() => mut.removeMember.mutate(m.id)}>Хасах</button>}</li>
        ))}
      </ul>
      <form className="form grid" onSubmit={submit}>
        <label>Нэр<input name="name" required /></label>
        <label>Утас<input name="phone" inputMode="tel" required /></label>
        <label>Түр нууц үг<input name="password" minLength={8} required /></label>
        <div className="act"><button className="btn pri" disabled={mut.addMember.isPending}>Туслах нэмэх</button>
          {mut.addMember.error && <span className="err">{mut.addMember.error.message}</span>}</div>
      </form>
    </section>
  );
}

function ThresholdsForm({ farmId }: { farmId: string }) {
  const th = useThresholds(farmId).data;
  const mut = useFarmMutations(farmId);
  if (!th) return null;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget), out: Thresholds = {};
    for (const m of Object.keys(METRICS) as Metric[]) out[m] = { warn: Number(f.get(`${m}.warn`)), alarm: Number(f.get(`${m}.alarm`)) };
    mut.saveThresholds.mutate(out);
  };
  return (
    <section className="panel">
      <h2>Дохиоллын босго</h2>
      <form className="form" onSubmit={submit}>
        <table className="table">
          <thead><tr><th /><th>Анхааруулга, доош</th><th>Аюул, доош</th></tr></thead>
          <tbody>
            {(Object.keys(METRICS) as Metric[]).map((m) => (
              <tr key={m}><td>{METRICS[m].label} ({METRICS[m].unit})</td>
                <td><input name={`${m}.warn`} type="number" step="any" defaultValue={th[m].warn} aria-label={`${METRICS[m].label} анхааруулга`} /></td>
                <td><input name={`${m}.alarm`} type="number" step="any" defaultValue={th[m].alarm} aria-label={`${METRICS[m].label} аюул`} /></td></tr>
            ))}
          </tbody>
        </table>
        <div className="act"><button className="btn pri" disabled={mut.saveThresholds.isPending}>Хадгалах</button>
          {mut.saveThresholds.isSuccess && <span className="muted">Хадгаллаа</span>}
          {mut.saveThresholds.error && <span className="err">{mut.saveThresholds.error.message}</span>}</div>
      </form>
    </section>
  );
}

function Devices({ farmId }: { farmId: string }) {
  const list = useDevices(farmId, true).data;
  const mut = useFarmMutations(farmId);
  const [token, setToken] = useState<string | null>(null);
  return (
    <section className="panel">
      <h2>Төхөөрөмж (gateway)</h2>
      <ul className="list">
        {list?.map((d) => (
          <li key={d.id}><b>{d.name}</b><span className="muted">{d.lastSeen ? `сүүлд ${ago(d.lastSeen)} өмнө` : 'холбогдоогүй'}</span>
            <button className="btn link sm" onClick={() => confirm(`${d.name}-г салгах уу?`) && mut.removeDevice.mutate(d.id)}>Салгах</button></li>
        ))}
      </ul>
      {token ? (
        <div className="token">
          <p><b>Энэ токеныг одоо хуулж аваарай.</b> Дахин харагдахгүй.</p>
          <code>{token}</code>
          <p className="muted">Туршихдаа: <code>npm run sim -- --url {location.origin} --token {token}</code></p>
          <button className="btn" onClick={() => setToken(null)}>Хуулсан</button>
        </div>
      ) : (
        <button className="btn pri" disabled={mut.addDevice.isPending}
          onClick={() => mut.addDevice.mutate('Gateway', { onSuccess: (r) => setToken(r.token) })}>Шинэ gateway холбох</button>
      )}
    </section>
  );
}
