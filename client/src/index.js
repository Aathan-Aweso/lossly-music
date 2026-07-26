import React from 'react';
import ReactDOM from 'react-dom/client';
import './index.css';
import App from './App';
import axios from 'axios';
import config from './config';

// Set base URL for API requests. config resolves to the serving origin in
// production, so the app works from any host, not just localhost.
axios.defaults.baseURL = config.API_URL;

const root = ReactDOM.createRoot(document.getElementById('root'));
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
); 