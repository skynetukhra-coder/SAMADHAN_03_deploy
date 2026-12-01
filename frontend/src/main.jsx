import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.jsx';
import axios from 'axios';
import { clearAuth, getStoredToken } from './utils/auth';

// Rewrite localhost dev URLs to relative paths and attach JWT Authorization header
axios.interceptors.request.use((config) => {
  if (config.url && (config.url.startsWith('http://localhost:5000') || config.url.startsWith('http://localhost:5001'))) {
    config.url = config.url.replace(/http:\/\/localhost:500[01]/, '');
  }
  const token = getStoredToken();
  if (token) {
    config.headers = config.headers || {};
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
}, (error) => Promise.reject(error));

// Redirect to login if an authenticated dashboard request returns 401
axios.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      const url = error.config?.url || '';
      if (!url.includes('/api/auth/login')) {
        clearAuth();
        if (window.location.pathname.includes('dashboard')) {
          window.location.href = '/login';
        }
      }
    }
    return Promise.reject(error);
  }
);

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
