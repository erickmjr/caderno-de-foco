import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';
import { ServicesProvider, ToastProvider, type Services } from './ui/state';
import { firebaseConfigured } from './infrastructure/firebase/app';
import { createFirebaseAuth } from './infrastructure/firebase/authService';
import { createFirestoreGateway } from './infrastructure/firebase/firestoreGateway';
import { createMemoryAuth, createMemoryGateway } from './infrastructure/memory/memory';
import './ui/styles.css';

// Raiz de composição: o único lugar que escolhe as implementações concretas.
// Modo demonstração (npm run dev:demo) roda tudo em memória, sem Firebase.
const demo = import.meta.env.VITE_DEMO === '1';

const services: Services = demo || !firebaseConfigured
  ? { auth: createMemoryAuth(), gateway: (() => { const g = createMemoryGateway(); return () => g; })() }
  : { auth: createFirebaseAuth(), gateway: createFirestoreGateway };

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ServicesProvider value={services}>
      <ToastProvider>
        <App configured={demo || firebaseConfigured} />
      </ToastProvider>
    </ServicesProvider>
  </StrictMode>,
);
