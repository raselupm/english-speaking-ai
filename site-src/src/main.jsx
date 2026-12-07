import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import { installTheme } from './theme.js';
import App from './App.jsx';

installTheme();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
