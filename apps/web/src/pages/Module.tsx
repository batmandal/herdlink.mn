import { useParams } from '@tanstack/react-router';
import { METRICS, MODULES, formatValue, levelFor, type Metric } from '@herdlink/shared';
import { useFarmId, useFarmMutations, useOverview, useReadings, useThresholds } from '../api';
import { hhmm } from '../format';

const METRIC_OF: Record<string, Metric> = { water: 'water_level', fence: 'fence_kv', feed: 'hay_days' };

function Chart({ metric, pts, warn, alarm }: { metric: Metric; pts: { ts: number; value: number }[]; warn: number; alarm: number }) {
  if (pts.length < 2) return <p className="muted">График гаргахад мэдээлэл хангалтгүй байна.</p>;
  const W = 640, H = 180, t0 = pts[0]!.ts, t1 = pts[pts.length - 1]!.ts;
  const top = METRICS[metric].unit === '%' ? 100 : Math.max(warn * 1.5, ...pts.map((p) => p.value)) * 1.1;
  const x = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * W;
  const y = (v: number) => H - (Math.max(0, Math.min(top, v)) / top) * H;
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.ts).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Сүүлийн 24 цаг: ${METRICS[metric].label}`}>
      <line x1="0" x2={W} y1={y(warn)} y2={y(warn)} className="th warn" />
      <line x1="0" x2={W} y1={y(alarm)} y2={y(alarm)} className="th alarm" />
      <path d={d} className="ln" />
    </svg>
  );
}

export default function ModulePage() {
  const { module } = useParams({ from: '/app/m/$module' });
  const metric = METRIC_OF[module];
  const farmId = useFarmId();
  const ov = useOverview(farmId).data;
  const th = useThresholds(farmId).data;
  const r = useReadings(farmId, metric ?? 'water_level', 24);
  const mut = useFarmMutations(farmId);
  if (!metric) return <p className="muted pad">Ийм модуль алга.</p>;
  if (ov && !ov.modules.includes(module as keyof typeof MODULES)) return <p className="muted pad">Энэ модуль идэвхгүй байна.</p>;

  const def = METRICS[metric];
  const v = ov?.state[metric];
  const t = th?.[metric];
  const lvl = v ? levelFor(metric, v.value, th) : 'ok';
  const action = 'action' in def ? def.action : null;
  const pending = action ? ov?.pending.find((c) => c.kind === action.kind) : undefined;
  return (
    <div className="page">
      <article className={`ic5 ${lvl === 'ok' ? 'okc' : lvl}`}>
        <div className="txt">
          <p className="when">{v ? `${lvl === 'ok' ? 'Хэвийн' : lvl === 'alarm' ? 'Аюул' : 'Анхааруулга'} · ${hhmm(v.ts)}` : 'Мэдээлэл ирээгүй'}</p>
          <h3>{v ? formatValue(metric, v.value) : '—'}</h3>
          <p className="sub">{t && `Анхааруулга < ${formatValue(metric, t.warn)} · Аюул < ${formatValue(metric, t.alarm)}`}</p>
          {action && (
            <div className="act">
              <button className="pri" disabled={!!pending || mut.command.isPending} onClick={() => mut.command.mutate(action.kind)}>
                {pending ? `${action.label}: ${pending.status === 'sent' ? 'төхөөрөмж рүү илгээсэн' : 'хүлээгдэж байна'}…` : action.label}
              </button>
              {mut.command.error && <span className="err">{mut.command.error.message}</span>}
            </div>
          )}
        </div>
      </article>
      <section className="panel">
        <h2>Сүүлийн 24 цаг</h2>
        {r.data && t ? <Chart metric={metric} pts={r.data} warn={t.warn} alarm={t.alarm} /> : <p className="muted">Ачаалж байна…</p>}
      </section>
    </div>
  );
}
