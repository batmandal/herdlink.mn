import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { METRICS, MODULES, formatValue, isMetric, type Alert, type Metric } from '@herdlink/shared';
import { useFarmId, useFarmMutations, useMe, useOverview, type OverviewRes } from '../api';
import { ago, hhmm } from '../format';

const MOD_NAME: Record<string, string> = { ...Object.fromEntries(Object.entries(MODULES).map(([k, v]) => [k, v.name])), gateway: 'Холболт' };
const MOD_PAGE: Record<string, string | undefined> = { water: '/m/water', fence: '/m/fence', feed: '/m/feed' };

/** most urgent first: not yet acknowledged, then alarm before warn, then the oldest */
function rank(a: Alert, b: Alert) {
  if (!a.ackedAt !== !b.ackedAt) return a.ackedAt ? 1 : -1;
  if (a.level !== b.level) return a.level === 'alarm' ? -1 : 1;
  return a.startedAt - b.startedAt;
}

const liveDetail = (a: Alert, ov: OverviewRes) => {
  const v = isMetric(a.metric) ? ov.state[a.metric] : undefined;
  return v && isMetric(a.metric) ? METRICS[a.metric].detail(v.value) : a.detail;
};

export function Home() {
  const farmId = useFarmId();
  const q = useOverview(farmId);
  const [focus, setFocus] = useState<string | null>(null);
  if (q.isPending) return <p className="muted pad">Ачаалж байна…</p>;
  if (q.isError) return <p className="err pad">{q.error.message}</p>;
  const ov = q.data;
  const sorted = [...ov.alerts].sort(rank);
  const open = sorted.filter((a) => !a.ackedAt);
  const acked = sorted.filter((a) => a.ackedAt);

  if (!open.length) {
    return (
      <div className="home">
        <StatusCard ov={ov} />
        {acked.length > 0 && <Acked list={acked} ov={ov} />}
      </div>
    );
  }
  const top = open.find((a) => a.id === focus) ?? open[0]!;
  const next = open.filter((a) => a !== top);
  return (
    <div className="home">
      <div className="hhead">
        <div><p className="hk">Хамгийн яаралтай нь эхэнд · {hhmm(Date.now())}</p><h1>{open.length} асуудал</h1></div>
      </div>
      <AlertCard a={top} ov={ov} farmId={farmId} />
      {next.length > 0 && (
        <section className="group" aria-label="Дараа нь">
          <h2>Дараа нь</h2>
          {next.map((a) => (
            <button key={a.id} className={`row ${a.level}`} onClick={() => setFocus(a.id)}>
              <span className="lv">{a.level === 'alarm' ? 'Аюул' : 'Анхаар'}</span>
              <b>{a.title}</b><span className="muted">{liveDetail(a, ov)}</span>
              <span className="muted when">{ago(a.startedAt)}</span>
            </button>
          ))}
        </section>
      )}
      {acked.length > 0 && <Acked list={acked} ov={ov} />}
    </div>
  );
}

function StatusCard({ ov }: { ov: OverviewRes }) {
  const vit: [string, string][] = [['Мал', `${ov.animals.toLocaleString('mn-MN')} толгой`]];
  for (const m of Object.keys(METRICS) as Metric[]) {
    const v = ov.state[m];
    if (v && ov.modules.includes(METRICS[m].module)) vit.push([METRICS[m].label, formatValue(m, v.value)]);
  }
  const connected = ov.gatewaySeen != null;
  return (
    <article className="hcalm ic5 okc">
      <div className="txt">
        <p className="when">Хэвийн</p>
        <h3>{connected ? 'Бүгд хэвийн' : 'Асуудал алга'}</h3>
        <p className="sub">
          {connected ? `Сүүлд ${hhmm(ov.gatewaySeen!)}-д шалгасан` : 'Төхөөрөмж холбогдоогүй тул одоохондоо зөвхөн малын бүртгэл ажиллаж байна.'}
        </p>
        <div className="act">
          {connected ? <Link to="/animals" className="pri">Малын бүртгэл</Link>
            : ov.role === 'owner' && <Link to="/settings" className="pri">Төхөөрөмж холбох</Link>}
        </div>
      </div>
      <dl className="vit">{vit.map(([l, v]) => <div key={l}><dt>{l}</dt><dd>{v}</dd></div>)}</dl>
    </article>
  );
}

function AlertCard({ a, ov, farmId }: { a: Alert; ov: OverviewRes; farmId: string }) {
  const me = useMe().data;
  const mut = useFarmMutations(farmId);
  const name = (id: string | null) => ov.members.find((m) => m.id === id)?.name;
  const pending = a.action ? ov.pending.find((c) => c.kind === a.action!.kind) : undefined;
  const v = isMetric(a.metric) ? ov.state[a.metric] : undefined;
  const page = MOD_PAGE[a.module];
  const helpers = ov.members.filter((m) => m.id !== me?.id);
  const busy = mut.patchAlert.isPending || mut.command.isPending;
  const err = mut.patchAlert.error ?? mut.command.error;

  return (
    <article className={`ic5 ${a.level}`} aria-live="polite">
      <div className="txt">
        <p className="when">Одоо · {MOD_NAME[a.module] ?? a.module} · {ago(a.startedAt)}</p>
        <h3>{a.title}</h3>
        <p className="sub">
          {liveDetail(a, ov)}
          {a.assignedTo && <> · {name(a.assignedTo) ?? 'Гишүүн'}-д даалгасан</>}
        </p>
        <div className="act">
          {a.action ? (
            <button className="pri" disabled={!!pending || busy} onClick={() => mut.command.mutate(a.action!.kind)}>
              {pending ? `${a.action.label}: ${pending.status === 'sent' ? 'төхөөрөмж рүү илгээсэн' : 'хүлээгдэж байна'}…` : a.action.label}
            </button>
          ) : null}
          <button className={a.action ? '' : 'pri'} disabled={busy} onClick={() => mut.patchAlert.mutate({ id: a.id, ack: true })}>Хүлээн авлаа</button>
          {helpers.length > 0 && (
            <select className="assign" aria-label="Даалгах" value={a.assignedTo ?? ''} disabled={busy}
              onChange={(e) => mut.patchAlert.mutate({ id: a.id, assignTo: e.target.value || null })}>
              <option value="">Даалгах…</option>
              {helpers.map((m) => <option key={m.id} value={m.id}>{m.name}-д даалгах</option>)}
            </select>
          )}
          {page && <Link to="/m/$module" params={{ module: a.module }}>Дэлгэрэнгүй</Link>}
        </div>
        {err && <p className="err" role="alert">{err.message}</p>}
      </div>
      <div className="viz">
        {v && isMetric(a.metric) ? (<><b>{formatValue(a.metric, v.value)}</b><span>{METRICS[a.metric].label} · {hhmm(v.ts)}</span></>)
          : a.metric === 'gateway' && ov.gatewaySeen ? (<><b>{hhmm(ov.gatewaySeen)}</b><span>Сүүлд мэдээлэл ирсэн</span></>)
          : <span>{MOD_NAME[a.module]}</span>}
      </div>
    </article>
  );
}

function Acked({ list, ov }: { list: Alert[]; ov: OverviewRes }) {
  const name = (id: string | null) => ov.members.find((m) => m.id === id)?.name ?? 'Гишүүн';
  return (
    <section className="group" aria-label="Хүлээн авсан">
      <h2>Хүлээн авсан, шийдэгдэхийг хүлээж байна</h2>
      {list.map((a) => (
        <div key={a.id} className="row quiet">
          <b>{a.title}</b><span className="muted">{liveDetail(a, ov)}</span>
          <span className="muted when">{name(a.ackedBy)} · {ago(a.ackedAt!)}</span>
        </div>
      ))}
    </section>
  );
}
