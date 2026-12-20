import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import './styles.css';
import { App } from './app';

if ('serviceWorker' in navigator) {
  const worker = import.meta.env.DEV ? '/dev-sw.js?dev-sw' : '/sw.js';
  void navigator.serviceWorker.register(worker, {
    type: import.meta.env.DEV ? 'module' : 'classic',
  });
}

const queryClient = new QueryClient();
const basename = import.meta.env.BASE_URL.replace(/\/$/, '') || undefined;

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename={basename}><App /></BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
