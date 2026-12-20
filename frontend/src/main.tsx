import React from 'react';
import ReactDOM from 'react-dom/client';
import './i18n';
import App from './App';
import './styles/index.css';
import './styles/instructor-design-v1.css';
import './styles/admin-design-v1.css';
import './styles/instructor-workspace-light-refinement.css';
import './styles/instructor-workspace-readable-contrast-v2.css';
import './styles/instructor-quiz-number-contrast-v1.css';

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
