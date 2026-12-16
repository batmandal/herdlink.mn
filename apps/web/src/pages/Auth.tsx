import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { useAuth } from '../api';
import { LOGO } from '../components/Shell';

function AuthFrame({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="auth">
      <div className="auth-box">
        <div className="brand"><svg viewBox="0 0 40 40" aria-hidden="true"><path d={LOGO} /></svg><span>HerdLink</span></div>
        <h1>{title}</h1>
        {children}
      </div>
    </div>
  );
}

const field = (form: FormData, k: string) => String(form.get(k) ?? '');

export function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    login.mutate({ phone: field(f, 'phone'), password: field(f, 'password') }, { onSuccess: () => nav({ to: '/' }) });
  };
  return (
    <AuthFrame title="Нэвтрэх">
      <form className="form" onSubmit={submit}>
        <label>Утасны дугаар<input name="phone" inputMode="tel" autoComplete="tel" placeholder="99112233" required /></label>
        <label>Нууц үг<input name="password" type="password" autoComplete="current-password" required /></label>
        {login.error && <p className="err" role="alert">{login.error.message}</p>}
        <button className="btn pri" disabled={login.isPending}>{login.isPending ? 'Нэвтэрч байна…' : 'Нэвтрэх'}</button>
      </form>
      <p className="muted">Бүртгэлгүй юу? <Link to="/register">Бүртгүүлэх</Link></p>
    </AuthFrame>
  );
}

export function Register() {
  const { register } = useAuth();
  const nav = useNavigate();
  const [pw, setPw] = useState('');
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    register.mutate(
      { name: field(f, 'name'), phone: field(f, 'phone'), password: pw, farmName: field(f, 'farmName') },
      { onSuccess: () => nav({ to: '/' }) },
    );
  };
  return (
    <AuthFrame title="Бүртгүүлэх">
      <form className="form" onSubmit={submit}>
        <label>Таны нэр<input name="name" autoComplete="name" required /></label>
        <label>Утасны дугаар<input name="phone" inputMode="tel" autoComplete="tel" placeholder="99112233" required /></label>
        <label>Нууц үг<input type="password" autoComplete="new-password" minLength={8} value={pw} onChange={(e) => setPw(e.target.value)} required />
          <small className="muted">Дор хаяж 8 тэмдэгт</small></label>
        <label>Аж ахуйн нэр<input name="farmName" placeholder="Жишээ нь: Баянхонгор, Өвөлжөө" required /></label>
        {register.error && <p className="err" role="alert">{register.error.message}</p>}
        <button className="btn pri" disabled={register.isPending}>{register.isPending ? 'Бүртгэж байна…' : 'Бүртгүүлэх'}</button>
      </form>
      <p className="muted">Бүртгэлтэй юу? <Link to="/login">Нэвтрэх</Link></p>
    </AuthFrame>
  );
}
