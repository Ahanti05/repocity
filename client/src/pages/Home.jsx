import { lazy, Suspense, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../App.jsx';
import { EXAMPLES, openRepo } from '../api.js';
import { Dusk, RepoForm } from '../parts/ui.jsx';
import { canDraw3D } from '../city/support.js';

const City = lazy(() => import('../city/City.jsx'));
const FEATURES = [
  ['Watch it grow', 'Press Replay and see years of commits build the city, one step at a time.'],
  ['Find the busy streets', 'Files that change often glow orange. They are usually the heart of the project.'],
  ['See what is connected', 'Lines of light show which file uses which.'],
  ['Ask about the code', 'Type a question in plain English and get the exact files and lines.'],
  ['Compare two repos', 'Put two projects side by side: size, languages, people and history.'],
  ['Get health tips', 'Spot very large files, missing tests and other things worth a look.'],
];

/** Plays the example repo's history in the background, again and again. */
function Backdrop() {
  const { still } = useApp();
  const [city, setCity] = useState(null);
  const [moment, setMoment] = useState(0);
  useEffect(() => { openRepo(EXAMPLES[0]).then(setCity, () => {}); }, []);
  useEffect(() => {
    if (!city) return undefined;
    const end = city.snapshots.length - 1;
    if (still) { setMoment(end); return undefined; }
    const t = setTimeout(() => setMoment(moment >= end ? 0 : moment + 1), moment >= end ? 14000 : 480);
    return () => clearTimeout(t);
  }, [city, moment, still]);
  if (!city || !canDraw3D()) return null;
  return <Suspense fallback={null}><City city={city} moment={moment} still={still} picked={-1} idle /></Suspense>;
}

export default function Home() {
  return (
    <main>
      <Dusk />
      <section className="relative h-svh min-h-[560px] overflow-hidden">
        <Backdrop />
        <div className="pointer-events-none absolute inset-0 bg-linear-to-r from-night/85 via-night/40 to-transparent" />
        <div className="relative mx-auto flex h-full max-w-6xl flex-col justify-center px-4 pt-14 sm:px-6">
          <h1 className="max-w-xl text-6xl sm:text-8xl">Every repo is a city</h1>
          <p className="mb-6 mt-4 max-w-md text-xl">Paste a GitHub link. Files become buildings, folders become districts, and history plays like a film.</p>
          <div className="max-w-md">
            <RepoForm />
            <p className="mt-3">Or open one now: {EXAMPLES.map((r) => <Link key={r} className="link mr-4 inline-block py-1" to={`/r/${r}`}>{r.split('/')[1]}</Link>)}</p>
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
        <h2 className="mb-8 text-5xl">What you can do here</h2>
        <dl className="grid gap-x-12 gap-y-8 sm:grid-cols-2">
          {FEATURES.map(([t, d]) => <div key={t} className="border-t border-edge pt-4"><dt className="text-xl font-semibold">{t}</dt><dd className="mt-1 max-w-md text-soft">{d}</dd></div>)}
        </dl>
        <h2 className="mb-6 mt-20 text-5xl">How to read the city</h2>
        <table className="w-full max-w-2xl text-left text-lg">
          <tbody>
            {[['Building', 'One file'], ['Taller', 'Bigger file'], ['Orange glow', 'Changes often'], ['Lit block', 'Folder'], ['Flash of light', 'Changed at this moment'], ['Colour', 'Kind of file']].map(([a, b]) => (
              <tr key={a} className="border-b border-edge"><th scope="row" className="py-2.5 pr-6 font-semibold">{a}</th><td className="text-soft">{b}</td></tr>
            ))}
          </tbody>
        </table>
      </section>
    </main>
  );
}
