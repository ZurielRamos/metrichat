import { useCallback, useSyncExternalStore } from "react";

/**
 * Devuelve `true` mientras la media query se cumpla y se actualiza al
 * redimensionar la ventana. Útil para montar componentes solo en ciertos
 * tamaños de pantalla (no solo ocultarlos con CSS), evitando sus peticiones.
 */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
