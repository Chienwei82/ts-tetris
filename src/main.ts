/* Punto de entrada delgado: la aplicación vive en src/app.ts (clase GameApp).
   Este archivo importa la app y registra el Service Worker en producción para
   soporte PWA sin conexión. */
import './app.js';

if (import.meta.env.PROD && 'serviceWorker' in navigator && !navigator.webdriver) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => { /* sin SW, el juego funciona igual */ });
  });
}
