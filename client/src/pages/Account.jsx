import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useApp } from '../App.jsx';
import { changePassword, deleteAccount, logout } from '../api.js';
import { Field, Page, Problem } from '../parts/ui.jsx';

export default function Account() {
  const { user, setUser } = useApp();
  const go = useNavigate();
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [sure, setSure] = useState(false);
  if (!user) return <Page title="Your account"><p>You are not logged in. <Link className="link" to="/login">Log in</Link></p></Page>;
  const leave = (job) => job.then(() => { go('/'); setUser(null); }, (e) => setError(e.message));
  const submit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    setNote('');
    try { await changePassword(Object.fromEntries(new FormData(form))); form.reset(); setError(''); setNote('Password changed. Other devices are logged out.'); } catch (err) { setError(err.message); }
  };
  return (
    <Page title="Your account">
      <div className="max-w-md">
        <div className="flex items-center gap-4">
          {user.avatar && <img src={user.avatar} alt="" className="size-12 rounded-full" />}
          <div className="min-w-0"><p className="truncate text-xl font-semibold">{user.name}</p><p className="truncate text-soft">{user.email ?? 'Logged in with GitHub'}</p></div>
        </div>
        <div className="mt-5 flex gap-2"><Link className="chip" to="/saved">Saved repos</Link><button className="chip" onClick={() => leave(logout())}>Log out</button></div>
        {error && <div className="mt-4"><Problem text={error} /></div>}
        <p role="status" className="mt-4 text-mint">{note}</p>
        {user.email && (
          <form onSubmit={submit} className="mt-6 grid gap-4 border-t border-edge pt-6">
            <h2 className="text-3xl">Change password</h2>
            <Field label="Current password" name="current" type="password" autoComplete="current-password" />
            <Field label="New password" name="next" type="password" autoComplete="new-password" minLength={8} hint="At least 8 characters" />
            <button className="main w-fit">Change password</button>
          </form>
        )}
        <section className="mt-10 border-t border-edge pt-6">
          <h2 className="text-3xl">Delete account</h2>
          <p className="mb-3 mt-2 text-soft">This removes your profile, saved repos and history. It cannot be undone.</p>
          {sure
            ? <div className="flex gap-2"><button className="chip !border-[#ff8f78]" onClick={() => leave(deleteAccount())}>Yes, delete it</button><button className="chip" onClick={() => setSure(false)}>Keep it</button></div>
            : <button className="chip" onClick={() => setSure(true)}>Delete account</button>}
        </section>
      </div>
    </Page>
  );
}
