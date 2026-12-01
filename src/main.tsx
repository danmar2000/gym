import { createRoot } from 'react-dom/client';
import { App } from './App';
import { load } from './data/store';
import './styles.css';

load().then(() => {
  createRoot(document.getElementById('root')!).render(<App />);
});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(new URL('sw.js', document.baseURI)).catch(() => {});
  });
}
