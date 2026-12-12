export const API_BASE_STORAGE_KEY = 'osega_api_base_v1';
export const DEFAULT_BACKEND_URL = 'https://osega.onrender.com';

export const IS_KNOWN_STATIC_HOST =
  typeof window !== 'undefined' &&
  /\.(github\.io|pages\.dev|gitlab\.io|netlify\.app|vercel\.app)$/i.test(window.location.hostname);

export const ENV_API_BASE = (
  import.meta.env.VITE_API_BASE ||
  (IS_KNOWN_STATIC_HOST ? DEFAULT_BACKEND_URL : '')
).replace(/\/+$/, '');

export function getSavedApiBase(): string {
  try {
    return (localStorage.getItem(API_BASE_STORAGE_KEY) || '').trim().replace(/\/+$/, '');
  } catch {
    return '';
  }
}

export function getActiveApiBase(): string {
  return getSavedApiBase() || ENV_API_BASE;
}
