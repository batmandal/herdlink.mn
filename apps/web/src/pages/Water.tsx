import { formatValue, levelFor } from '@herdlink/shared';
import { useFarmId, useFarmMutations, useOverview, useReadings, useThresholds } from '../api';
import { hhmm } from '../format';

function Spark({ pts, warn, alarm }: { pts: { ts: number; value: number }[]; warn: number; alarm: number }) {
  if (pts.length < 2) return <p className="muted">График гаргахад мэдээлэл хангалтгүй байна.</p>;
  const W = 640, H = 180, t0 = pts[0]!.ts, t1 = pts[pts.length - 1]!.ts;
  const x = (t: number) => ((t - t0) / Math.max(1, t1 - t0)) * W;
  const y = (v: number) => H - (Math.max(0, Math.min(100, v)) / 100) * H;
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.ts).toFixed(1)},${y(p.value).toFixed(1)}`).join('');
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="Сүүлийн 24 цагийн усны түвшин">
      <line x1="0" x2={W} y1={y(warn)} y2={y(warn)} className="th warn" />
      <line x1="0" x2={W} y1={y(alarm)} y2={y(alarm)} className="th alarm" />
      <path d={d} className="ln" />
    </svg>
  );
}

export default function Water() {
  const farmId = useFarmId();
  const ov = useOverview(farmId).data;
  const th = useThresholds(farmId).data;
  const r = useReadings(farmId, 'water_level', 24);
  const mut = useFarmMutations(farmId);
  const v = ov?.state.water_level;
  const pending = ov?.pending.find((c) => c.kind === 'pump_on');
  const lvl = v ? levelFor('water_level', v.value, th) : 'ok';
  return (
    <div className="page">
      <div className="head"><h1>Усны сав</h1></div>
      <article className={`card ${lvl}`}>
        <div className="txt">
          <p className="eyebrow">{v ? `Сүүлд ${hhmm(v.ts)}` : 'Мэдээлэл алга'}</p>
          <h1>{v ? formatValue('water_level', v.value) : '—'}</h1>
          <p className="sub">{th && `Анхааруулга ${th.water_level.warn}%-иас доош · аюул ${th.water_level.alarm}%-иас доош`}</p>
          <div className="act">
            <button className="btn pri" disabled={!!pending || mut.command.isPending} onClick={() => mut.command.mutate('pump_on')}>
              {pending ? `Насос: ${pending.status === 'sent' ? 'төхөөрөмж рүү илгээсэн' : 'хүлээгдэж байна'}…` : 'Насос асаах'}
            </button>
            {mut.command.error && <span className="err">{mut.command.error.message}</span>}
          </div>
        </div>
      </article>
      <section className="panel">
        <h2>Сүүлийн 24 цаг</h2>
        {r.data && th ? <Spark pts={r.data} warn={th.water_level.warn} alarm={th.water_level.alarm} /> : <p className="muted">Ачаалж байна…</p>}
      </section>
    </div>
  );
}
