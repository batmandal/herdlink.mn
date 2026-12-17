import { useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClientProvider, useMutation } from '@tanstack/react-query';
import { api, queryClient } from './api';
import './login.css';

const LOGO = 'M20 4c-3 5-3 9 0 13 3-4 3-8 0-13zM36 20c-5-3-9-3-13 0 4 3 8 3 13 0zM20 36c3-5 3-9 0-13-3 4-3 8 0 13zM4 20c5 3 9 3 13 0-4-3-8-3-13 0zM8.7 8.7c1.4 5.6 4.2 8.4 8.5 8.5-.1-4.3-2.9-7.1-8.5-8.5zM31.3 8.7c-5.6 1.4-8.4 4.2-8.5 8.5 4.3-.1 7.1-2.9 8.5-8.5zM31.3 31.3c-1.4-5.6-4.2-8.4-8.5-8.5.1 4.3 2.9 7.1 8.5 8.5zM8.7 31.3c5.6-1.4 8.4-4.2 8.5-8.5-4.3.1-7.1 2.9-8.5 8.5z';
const useHash = () => { const [h, setH] = useState(location.hash); useEffect(() => { const f = () => setH(location.hash); addEventListener('hashchange', f); return () => removeEventListener('hashchange', f); }, []); return h; };

function Login() {
  const reg = useHash() === '#register';
  const [v, setV] = useState({ name: '', farmName: '', phone: '', password: '' });
  useEffect(() => { document.title = 'HerdLink — ' + (reg ? 'Бүртгүүлэх' : 'Нэвтрэх'); }, [reg]);
  useEffect(() => { fetch('/api/me', { credentials: 'same-origin' }).then((r) => { if (r.ok) location.replace('/'); }); }, []);
  const m = useMutation({
    mutationFn: () => api(reg ? '/auth/register' : '/auth/login', { method: 'POST', body: reg ? v : { phone: v.phone, password: v.password } }),
    onSuccess: () => location.replace('/'),
  });
  const field = (k: keyof typeof v) => ({ name: k, value: v[k], onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }) });
  const submit = (e: FormEvent) => { e.preventDefault(); m.mutate(); };
  return (
    <>
      <div className="brand"><svg viewBox="0 0 40 40" aria-hidden="true"><path fill="currentColor" d={LOGO} /></svg><b>HerdLink</b></div>
      <div className="card">
        <h1>{reg ? 'Бүртгүүлэх' : 'Нэвтрэх'}</h1>
        <p className="lead">{reg ? 'Өөрийн аж ахуйг үүсгээд, гэр бүл, туслахаа дараа нь нэмнэ' : 'Утасны дугаар, нууц үгээрээ нэвтэрнэ үү'}</p>
        <form onSubmit={submit} noValidate>
          {reg && <label>Таны нэр<input autoComplete="name" {...field('name')} /></label>}
          {reg && <label>Аж ахуй, өвөлжөөний нэр<input placeholder="Жишээ нь: Хүрэн толгойн өвөлжөө" {...field('farmName')} /></label>}
          <label>Утасны дугаар<input inputMode="tel" autoComplete="tel" placeholder="9911 2233" {...field('phone')} /></label>
          <label>Нууц үг<input type="password" autoComplete={reg ? 'new-password' : 'current-password'} {...field('password')} /></label>
          {m.error && <p className="err" role="alert">{m.error.message === 'Failed to fetch' ? 'Сүлжээнд холбогдож чадсангүй' : m.error.message}</p>}
          <button id="b" disabled={m.isPending}>{reg ? 'Бүртгүүлэх' : 'Нэвтрэх'}</button>
        </form>
      </div>
      {reg
        ? <p className="sw">Бүртгэлтэй юу? <a href="#">Нэвтрэх</a></p>
        : <p className="sw">Шинэ хэрэглэгч үү? <a href="#register">Бүртгүүлэх</a></p>}
    </>
  );
}

createRoot(document.getElementById('root')!).render(<QueryClientProvider client={queryClient}><Login /></QueryClientProvider>);
