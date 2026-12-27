import React from 'react';
import ReactDOM from 'react-dom/client';
import { ErrorBoundary } from '@leurn/viewer-canvas';
import { App } from './App.js';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary
      fallbackTitle="Leurn Ontology Viewer encountered an unexpected error"
      fallbackMessage="Reload the page or open a different ontology file to continue inspecting locally."
      reloadLabel="Reload Viewer"
    >
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);
