import { createContext, lazy, Suspense, useContext, useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes, useLocation } from 'react-router-dom';
import { abilities, me } from './api.js';
import { Page } from './parts/ui.jsx';
import Palette from './parts/Palette.jsx';
import { Icon } from './parts/icons.jsx';
import Home from './pages/Home.jsx';

const Repo = lazy(() => import('./pages/Repo.jsx'));
const Compare = lazy(() => import('./pages/Compare.jsx'));
const Saved = lazy(() => import('./pages/Saved.jsx'));
const Login = lazy(() => import('./pages/Login.jsx'));
const Account = lazy(() => import('./pages/Account.jsx'));

const AppContext = createContext(null);
export const useApp = () => useContext(AppContext);

export default function App() {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const [still, setStill] = useState(calm.matches);
  const [can, setCan] = useState({ server: false, ai: false, login: false });
  const [user, setUser] = useState(null);
  const { pathname } = useLocation();
  const [search, setSearch] = useState(false);
  const [top, setTop] = useState(true);
  useEffect(() => { const s = () => setTop(scrollY < 40); s(); addEventListener('scroll', s, { passive: true }); return () => removeEventListener('scroll', s); }, [pathname]);

  useEffect(() => { abilities().then(setCan); me().then(setUser, () => {}); }, []);
  useEffect(() => { document.documentElement.classList.toggle('calm', still); }, [still]);
  useEffect(() => { if (!pathname.startsWith('/r/')) { scrollTo(0, 0); document.title = 'RepoCity: see any GitHub repo as a city at night'; } }, [pathname]);

  const tab = ({ isActive }) => `px-2.5 py-2 font-semibold underline-offset-8 decoration-2 decoration-lamp ${isActive ? 'underline' : 'text-soft hover:text-ink'}`;
  return (
    <AppContext.Provider value={{ still, setStill, can, user, setUser }}>
      <header className={`fixed inset-x-0 top-0 z-20 flex h-14 items-center justify-between gap-3 border-b px-4 transition-colors duration-300 sm:px-6 ${pathname === '/' && top ? 'border-transparent' : 'border-white/10 bg-night/90'}`}>
        <Link to="/" className="font-sign text-3xl font-extrabold leading-none">RepoCity</Link>
        <nav aria-label="Main" className="flex items-center">
          <button className="mr-1 inline-flex min-h-10 items-center gap-2 px-2 font-semibold text-soft hover:text-ink" onClick={() => setSearch(true)}><Icon name="search" /><span className="max-sm:sr-only">Search</span><kbd className="rounded border border-edge px-1.5 text-sm max-md:hidden">Ctrl K</kbd></button>
          <NavLink to="/compare" className={tab}>Compare</NavLink>
          <NavLink to="/saved" className={tab}>Saved</NavLink>
          {user && <NavLink to="/account" className={tab}><span className="inline-block max-w-24 truncate align-bottom">{user.name}</span></NavLink>}
          {can.login && !user && <Link to="/login" className="main ml-2">Log in</Link>}
        </nav>
      </header>
      <Palette open={search} setOpen={setSearch} />
      <Suspense fallback={<Page><p role="status">Loading</p></Page>}>
        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/r/:owner/:name/:tab?" element={<Repo />} />
          <Route path="/compare" element={<Compare />} />
          <Route path="/saved" element={<Saved />} />
          <Route path="/login" element={<Login />} />
          <Route path="/account" element={<Account />} />
          <Route path="*" element={<Page title="Nothing here"><Link className="link" to="/">Go to the start page</Link></Page>} />
        </Routes>
      </Suspense>
    </AppContext.Provider>
  );
}
