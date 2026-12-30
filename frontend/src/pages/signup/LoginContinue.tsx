import { useEffect } from 'react';
import { AppLoader } from '../../components/AppLoader';

/**
 * Recibe la sesión que entrega el registro del sitio web: /login/continue#token=...&to=/cuenta
 * El token viene en el fragmento (#), que el navegador no envía al servidor. Se guarda, se borra
 * de la barra de direcciones y se recarga en el destino para que la sesión arranque normal.
 */
export function LoginContinue() {
  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const token = params.get('token');
    const to = params.get('to') ?? '/';
    // Solo rutas internas: evita que el enlace lleve a otro sitio.
    const safeTo = to.startsWith('/') && !to.startsWith('//') && !to.startsWith('/\\') ? to : '/';
    window.history.replaceState(null, '', '/login/continue');
    if (!token || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token)) {
      window.location.replace('/login');
      return;
    }
    localStorage.setItem('token', token);
    window.location.replace(safeTo);
  }, []);

  return <AppLoader />;
}
