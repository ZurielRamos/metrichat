import { lazy, Suspense, useEffect, useRef } from "react";
import { useAuth } from "@/context/AuthContext";

// La tarjeta (y sus animaciones) se descarga solo cuando hay una invitación.
const PendingInvitesCard = lazy(() => import("./PendingInvitesCard"));

const SOCKET_URL = import.meta.env.VITE_WS_URL
  ? import.meta.env.VITE_WS_URL.replace("/ws", "/ws/notifications")
  : window.location.origin + "/ws/notifications";

/**
 * Punto de entrada ligero: escucha invitaciones nuevas en tiempo real y monta la
 * tarjeta solo cuando existe alguna. No añade nada pesado al bundle inicial:
 * `socket.io-client` y la tarjeta se importan dinámicamente.
 */
export function PendingInvites() {
  const { user, syncAccess } = useAuth();
  const userId = user?.id;
  const hasInvites = !!user?.pendingInvites?.length;

  // Siempre apunta a la versión más reciente de syncAccess sin reconectar el socket.
  const syncRef = useRef(syncAccess);
  syncRef.current = syncAccess;

  // Tiempo real: el backend emite `invites:changed` al usuario invitado.
  useEffect(() => {
    if (!userId) return;
    let disposed = false;
    let cleanup: (() => void) | undefined;

    import("socket.io-client").then(({ io }) => {
      if (disposed) return;
      const socket = io(SOCKET_URL, {
        query: { userId },
        transports: ["websocket", "polling"],
        withCredentials: true,
      });
      const sync = () => void syncRef.current();
      socket.on("invites:changed", sync);
      // Al reconectar pudimos perdernos eventos: re-sincronizamos.
      socket.io.on("reconnect", sync);
      cleanup = () => {
        socket.off("invites:changed", sync);
        socket.disconnect();
      };
    });

    return () => {
      disposed = true;
      cleanup?.();
    };
  }, [userId]);

  // Respaldo: al volver a la pestaña se revisa por si el socket estuvo caído.
  useEffect(() => {
    if (!userId) return;
    const onVisible = () => {
      if (document.visibilityState === "visible") void syncRef.current();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [userId]);

  if (!hasInvites) return null;

  return (
    <Suspense fallback={null}>
      <PendingInvitesCard />
    </Suspense>
  );
}
