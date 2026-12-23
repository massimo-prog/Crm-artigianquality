import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { attivaAggiornamenti } from './lib/aggiornamento';
import { applicaTema } from './lib/tema';
import '@fontsource-variable/eb-garamond';
import './styles.css';

applicaTema();
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
if (import.meta.env.PROD) attivaAggiornamenti();
