import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/fredoka';
import '../styles.css';
import { installClog } from '../lib/clog.js';
import { installTheme } from '../lib/theme.js';
import Login from './Login.jsx';

installClog();
installTheme();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <Login />
  </StrictMode>,
);
