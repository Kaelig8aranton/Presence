import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App.tsx';
import { DataProvider } from './context/DataContext.tsx';
import { AuthProvider } from './context/AuthContext.tsx';
import { LanguageProvider } from './context/LanguageContext.tsx';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <LanguageProvider>
        <AuthProvider>
          <DataProvider>
            <App />
          </DataProvider>
        </AuthProvider>
      </LanguageProvider>
    </BrowserRouter>
  </React.StrictMode>,
);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js')
      .then(reg => {
        console.log('Service Worker registered successfully with scope: ', reg.scope);
        
        // Vérifier immédiatement si une nouvelle version est disponible à chaque reprise (PWA / Mobile / Onglet)
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') {
            reg.update().catch(() => {});
          }
        });
        window.addEventListener('focus', () => {
          reg.update().catch(() => {});
        });
      })
      .catch(err => {
        console.error('Service Worker registration failed: ', err);
      });
      
    // Demander la persistance du stockage local (pour éviter la déconnexion et la perte de session sur iOS PWA)
    if (navigator.storage && navigator.storage.persist) {
      navigator.storage.persist().then(granted => {
        console.log('Storage persist status:', granted ? 'granted' : 'denied');
      });
    }
  });
}

