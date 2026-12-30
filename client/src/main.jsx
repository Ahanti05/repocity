import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import App from './App.jsx';
import './index.css';

// After an update, a page that was already open asks for files that are gone. Loading it again fixes that.
addEventListener('vite:preloadError', (e) => {
  if (sessionStorage.getItem('repocity-reloaded')) return;
  sessionStorage.setItem('repocity-reloaded', '1');
  e.preventDefault();
  location.reload();
});

createRoot(document.getElementById('root')).render(<HashRouter><App /></HashRouter>);
