import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './app/App';
import { preloadFiles } from './app/project-views';
import { markFirstKey } from './shared/ui/first-key';
import './main.css';

markFirstKey();
preloadFiles();
ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
    <React.StrictMode>
        <App />
    </React.StrictMode>,
);
