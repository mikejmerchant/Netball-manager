import React from 'react';
import { createRoot } from 'react-dom/client';
import NetballManager from './app.jsx';
import './responsive.css';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <NetballManager />
  </React.StrictMode>,
);
