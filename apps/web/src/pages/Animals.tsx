import { useDeferredValue, useEffect, useState, type FormEvent } from 'react';
import { useSearch } from '@tanstack/react-router';
import { SPECIES, type AnimalInput } from '@herdlink/shared';
import { useAnimals, useFarmId, useFarmMutations, useOverview } from '../api';

export default function Animals() {
  const farmId = useFarmId();
  const { q: fromBar } = useSearch({ from: '/app/animals' });
  const [q, setQ] = useState(fromBar ?? '');
  useEffect(() => { if (fromBar !== undefined) setQ(fromBar); }, [fromBar]);
  const dq = useDeferredValue(q.trim());
  const list = useAnimals(farmId, dq);
  const ov = useOverview(farmId).data;
  const mut = useFarmMutations(farmId);
  const [adding, setAdding] = useState(false);

  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget, f = new FormData(form);
    const by = String(f.get('birthYear') ?? '');
    const body: AnimalInput = {
      tag: String(f.get('tag')), species: String(f.get('species')) as AnimalInput['species'], sex: String(f.get('sex')) as AnimalInput['sex'],
      birthYear: by ? Number(by) : null, name: String(f.get('name') ?? '') || null,
    };
    mut.addAnimal.mutate(body, { onSuccess: () => { form.reset(); (form.elements.namedItem('tag') as HTMLInputElement).focus(); } });
  };

  return (
    <div className="page">
      <div className="head">
        <span className="muted">{ov ? `${ov.animals.toLocaleString('mn-MN')} толгой` : ''}</span>
        <button className="btn pri" onClick={() => setAdding((v) => !v)}>{adding ? 'Хаах' : 'Мал нэмэх'}</button>
      </div>
      {adding && (
        <form className="form panel grid" onSubmit={submit}>
          <label>Ээмгийн дугаар<input name="tag" required autoFocus /></label>
          <label>Төрөл<select name="species" defaultValue="хонь">{SPECIES.map((s) => <option key={s}>{s}</option>)}</select></label>
          <label>Хүйс<select name="sex" defaultValue="эм"><option>эм</option><option>эр</option></select></label>
          <label>Төрсөн он<input name="birthYear" inputMode="numeric" pattern="\d{4}" placeholder="2023" /></label>
          <label>Нэр / тэмдэглэл<input name="name" placeholder="заавал биш" /></label>
          <div className="act">
            <button className="btn pri" disabled={mut.addAnimal.isPending}>Хадгалах</button>
            {mut.addAnimal.error && <span className="err" role="alert">{mut.addAnimal.error.message}</span>}
          </div>
        </form>
      )}
      <input className="search" type="search" placeholder="Ээмгийн дугаар эсвэл нэрээр хайх" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Хайх" />
      {list.isError && <p className="err">{list.error.message}</p>}
      {list.data && list.data.length === 0 && <p className="muted pad">{dq ? 'Олдсонгүй.' : 'Одоохондоо мал бүртгээгүй байна.'}</p>}
      {list.data && list.data.length > 0 && (
        <table className="table">
          <thead><tr><th>Ээмэг</th><th>Төрөл</th><th>Хүйс</th><th>Он</th><th>Нэр</th>{ov?.role === 'owner' && <th />}</tr></thead>
          <tbody>
            {list.data.map((a) => (
              <tr key={a.id}>
                <td><b>{a.tag}</b></td><td>{a.species}</td><td>{a.sex}</td><td>{a.birthYear ?? '—'}</td><td>{a.name ?? ''}</td>
                {ov?.role === 'owner' && <td><button className="btn link sm" onClick={() => confirm(`${a.tag}-г устгах уу?`) && mut.deleteAnimal.mutate(a.id)}>Устгах</button></td>}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
