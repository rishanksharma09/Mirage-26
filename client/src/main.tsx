import React from 'react';
import ReactDOM from 'react-dom/client';
import { Analytics } from '@vercel/analytics/react';
import { App } from './App';
import { AdminApp } from './admin/AdminApp';
import { ProjectorLeaderboard } from './admin/ProjectorLeaderboard';
import './index.css';

// /admin/leaderboard  → projector/TV view (needs ADMIN_TOKEN)
// /admin              → organiser panel (needs ADMIN_TOKEN)
// everything else     → game app
const path = window.location.pathname.replace(/\/+$/, '');
const isProjector = path === '/admin/leaderboard';
const isAdmin = path === '/admin';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isProjector ? <ProjectorLeaderboard /> : isAdmin ? <AdminApp /> : <App />}
    <Analytics />
  </React.StrictMode>
);
