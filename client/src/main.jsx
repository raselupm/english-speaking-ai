import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/fredoka';
import './styles.css';
import { installClog } from './lib/clog.js';
import { installTheme } from './lib/theme.js';
import App from './App.jsx';

installClog();
installTheme();

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
