/** Avisa a la lista de canales que algún canal cambió (por ejemplo su estado) para que se recargue. */
const EVENT = "channels:changed";

export function notifyChannelsChanged() {
  window.dispatchEvent(new Event(EVENT));
}

export function onChannelsChanged(handler: () => void) {
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}
