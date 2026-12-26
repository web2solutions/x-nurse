import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { serveAtlasFrom } from '@x-nurse/ui/atlas-files';
import './styles.css';
import { App } from './app';

if ('serviceWorker' in navigator) {
  const base = import.meta.env.BASE_URL;
  const worker = import.meta.env.DEV ? `${base}dev-sw.js?dev-sw` : `${base}sw.js`;
  void navigator.serviceWorker.register(worker, {
    scope: base,
    type: 'classic',
  });
}

serveAtlasFrom(import.meta.env.BASE_URL);

const queryClient = new QueryClient();
const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || undefined;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename={basename}><App /></BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
