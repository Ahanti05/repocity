import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../App.jsx';
import { EXAMPLES, openRepo } from '../api.js';
import { Dusk, RepoForm, baseName, day, num } from '../parts/ui.jsx';
import { filesAt } from '../../../shared/insights.js';
import { kindOf } from '../../../shared/core.js';
import { canDraw3D } from '../city/support.js';

const City = lazy(() => import('../city/City.jsx'));

/** One screen of the story. The camera behind it is moved by the page scroll. */
function Chapter({ title, children, last }) {
  return (
    <section className={`relative flex items-end pb-16 md:items-center md:pb-0 ${last ? 'min-h-svh' : 'min-h-[135svh]'}`}>
      <div className="story w-full max-w-md">
        <h2 className="text-5xl sm:text-6xl">{title}</h2>
        <div className="mt-4 text-xl">{children}</div>
      </div>
    </section>
  );
}

export default function Home() {
  const { still } = useApp();
  const [city, setCity] = useState(null);
  const [moment, setMoment] = useState(0);
  const [chapter, setChapter] = useState(0);
  const story = useRef();
  const meter = useRef();
  const director = useRef({ progress: 0, x: 0, y: 0 });
  const busy = useMemo(() => city && filesAt(city).filter((f) => kindOf(f.path) === 'code').reduce((b, f) => (f.changes > b.changes ? f : b)), [city]);
  const end = city ? city.snapshots.length - 1 : 0;

  useEffect(() => { openRepo(EXAMPLES[0], undefined, { quiet: true }).then(setCity, () => {}); }, []);

  // The first screen builds the city once. After that, scrolling is in charge.
  useEffect(() => {
    if (!city) return undefined;
    if (still) { setMoment(end); return undefined; }
    if (chapter !== 0 || moment >= end) return undefined;
    const t = setTimeout(() => setMoment(moment + 1), 170);
    return () => clearTimeout(t);
  }, [city, moment, still, chapter, end]);

  useEffect(() => {
    const scroll = () => {
      if (!story.current) return;
      const p = Math.max(0, scrollY / (story.current.offsetHeight - innerHeight)) * 4;
      director.current.progress = p;
      setChapter(Math.round(Math.min(4, p)));
      if (meter.current) meter.current.style.transform = `scaleX(${Math.min(1, p / 4)})`;
      if (city && !still && p > 0.45) {
        // Scrolling through the second screen runs through the whole history.
        const part = Math.min(1, Math.max(0, (p - 0.55) / 0.85));
        setMoment(Math.round(part * end));
      }
    };
    const point = (e) => { director.current.x = e.clientX / innerWidth - 0.5; director.current.y = e.clientY / innerHeight - 0.5; };
    scroll();
    addEventListener('scroll', scroll, { passive: true });
    addEventListener('resize', scroll);
    addEventListener('pointermove', point, { passive: true });
    return () => { removeEventListener('scroll', scroll); removeEventListener('resize', scroll); removeEventListener('pointermove', point); };
  }, [city, still, end]);

  const snap = city?.snapshots[moment];
  return (
    <main>
      <Dusk />
      <div ref={story} className="relative">
        <div className="sticky top-0 h-svh overflow-hidden">
          {city && canDraw3D() && (
            <Suspense fallback={null}>
              <div className="arrive absolute inset-0"><City city={city} moment={moment} still={still} picked={-1} idle director={director} links={chapter === 3 ? city.links.links : null} weather={chapter === 4 ? 'sunrise' : 'clear'} /></div>
            </Suspense>
          )}
          <div className="pointer-events-none absolute inset-0 bg-linear-to-t from-night via-night/20 to-transparent md:bg-linear-to-r md:from-night/90 md:via-night/35" />
          <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-linear-to-b from-night/90 to-transparent" />
          <div ref={meter} className="absolute bottom-0 left-0 h-0.5 w-full origin-left scale-x-0 bg-lamp" />
        </div>
        <div className="relative mx-auto -mt-[100svh] max-w-6xl px-4 sm:px-6">
          <section className="flex min-h-svh flex-col justify-end pb-16 pt-20 md:justify-center md:pb-0">
            <h1 className="max-w-2xl text-7xl sm:text-8xl lg:text-9xl">{'Every repo is a city'.split(' ').map((w, i) => <span key={i} className="lift"><span style={{ animationDelay: `${i * 90}ms` }}>{w}&nbsp;</span></span>)}</h1>
            <p className="mb-6 mt-5 max-w-md text-xl">Paste a GitHub link. Files become buildings, folders become districts, and history plays like a film.</p>
            <div className="max-w-md">
              <RepoForm />
              <p className="mt-3">Or open one now: {EXAMPLES.map((r) => <Link key={r} className="link mr-4 inline-block py-1" to={`/r/${r}`}>{r.split('/')[1]}</Link>)}</p>
            </div>
          </section>
          <Chapter title="Scroll through time">
            <p>This is express, the web framework. Keep scrolling and watch {city ? num(city.totalCommits) : 'thousands of'} commits build it.</p>
            {snap && <p className="mt-5 font-sign text-6xl font-extrabold tabular-nums text-lamp" aria-hidden="true">{day(snap.date)}</p>}
            {snap && <p className="mt-1 truncate text-base text-soft" aria-hidden="true">{snap.message}</p>}
          </Chapter>
          <Chapter title="Find the busy streets">
            <p>Files that change often glow orange. They are usually the heart of a project, and the place where bugs hide.</p>
            {busy && <p className="mt-4">Here it is <Link className="link font-semibold" to={`/r/${city.repo}?file=${encodeURIComponent(busy.path)}`}>{baseName(busy.path)}</Link>, changed in {busy.changes} of {end} steps.</p>}
          </Chapter>
          <Chapter title="See what connects">
            <p>Each line of light is one file using another. Follow the light to see what could break when you change something.</p>
            {city && <p className="mt-4">{num(city.links.links.length)} links found in express.</p>}
          </Chapter>
          <Chapter title="Now visit your own" last>
            <p className="mb-6">Paste any public repo. Then take the drone out and fly between your own files.</p>
            <RepoForm />
          </Chapter>
        </div>
      </div>

      <section className="relative bg-night">
        <div className="mx-auto grid max-w-6xl gap-14 px-4 py-24 sm:px-6 md:grid-cols-[1.1fr_1fr]">
          <div>
            <h2 className="mb-6 text-5xl">More than a view</h2>
            <dl>
              {[['Ask the code', 'Type a question in plain English and get the exact files and lines.'], ['Compare two repos', 'See size, languages, people and history side by side.'], ['Get health tips', 'Spot very large files, missing tests and other things worth a look.'], ['Keep your list', 'Save repos and open them again later.']].map(([t, d]) => (
                <div key={t} className="grid gap-x-6 border-t border-edge py-4 sm:grid-cols-[11rem_1fr]"><dt className="text-lg font-semibold">{t}</dt><dd className="text-soft">{d}</dd></div>
              ))}
            </dl>
          </div>
          <div>
            <h2 className="mb-6 text-5xl">How to read it</h2>
            <table className="w-full text-left text-lg"><tbody>
              {[['Building', 'One file'], ['Taller', 'Bigger file'], ['Orange glow', 'Changes often'], ['Lit block', 'Folder'], ['Flash of light', 'Changed at this moment'], ['Colour', 'Kind of file']].map(([a, b]) => <tr key={a} className="border-t border-edge"><th scope="row" className="py-2.5 pr-6 font-semibold">{a}</th><td className="text-soft">{b}</td></tr>)}
            </tbody></table>
          </div>
        </div>
      </section>
    </main>
  );
}
