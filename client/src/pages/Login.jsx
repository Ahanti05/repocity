import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { useApp } from '../App.jsx';
import { login, signup } from '../api.js';
import { Field, Page, Problem } from '../parts/ui.jsx';

export default function Login() {
  const { user, setUser, can } = useApp();
  const [params] = useSearchParams();
  const go = useNavigate();
  const [isNew, setIsNew] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(params.get('github') === 'failed' ? 'GitHub login did not work. Please try again.' : '');
  if (user) return <Navigate to="/saved" replace />;
  const submit = async (e) => {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true);
    setError('');
    try { setUser(await (isNew ? signup : login)(form)); go('/saved'); } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <Page>
      <div className="glass mx-auto mt-6 max-w-md p-6 sm:p-8">
        <h1 className="text-5xl">{isNew ? 'Create your account' : 'Welcome back'}</h1>
        <p className="mb-6 mt-2 text-soft">Keep your saved repos and history on every device.</p>
        {!can.login ? <p>Accounts are off on this copy of RepoCity. Everything else works, and saved repos stay in your browser. <Link className="link" to="/">Go to the start page</Link></p> : (
          <>
            <form onSubmit={submit} className="grid gap-4">
              {isNew && <Field label="Name" name="name" autoComplete="name" maxLength={60} />}
              <Field label="Email" name="email" type="email" autoComplete="email" />
              <Field key={isNew} label="Password" name="password" type="password" autoComplete={isNew ? 'new-password' : 'current-password'} minLength={isNew ? 8 : undefined} hint={isNew ? 'At least 8 characters' : undefined} />
              {error && <Problem text={error} />}
              <button className="main mt-1" disabled={busy}>{isNew ? 'Create account' : 'Log in'}</button>
            </form>
            {can.github && <a className="chip mt-3 w-full" href="/api/auth/github">Continue with GitHub</a>}
            <p className="mt-5">{isNew ? 'Already have an account?' : 'New here?'} <button className="link py-1" onClick={() => { setIsNew(!isNew); setError(''); }}>{isNew ? 'Log in' : 'Create an account'}</button></p>
          </>
        )}
      </div>
    </Page>
  );
}
