import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './app/App';
import { preloadFiles } from './app/project-views';
import { keepComposingKeys } from './shared/ui/composing-keys';
import { markFirstKey } from './shared/ui/first-key';
import './main.css';

// before anything else listens to the window's keys
keepComposingKeys();
markFirstKey();
preloadFiles();
ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
    <React.StrictMode>
        <App />
    </React.StrictMode>,
);
