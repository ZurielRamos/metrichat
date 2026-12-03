/**
 * Evita que los modales se cierren al hacer clic fuera de ellos.
 *
 * Cerrar por accidente un formulario hace perder lo que el usuario ya escribió,
 * así que los modales solo se cierran con sus botones (Cancelar / X). Al hacer
 * clic en el fondo, el panel hace una pequeña animación para indicar que sigue
 * abierto.
 *
 * Funciona con un único listener en fase de captura: detecta si el clic cayó
 * directamente sobre el fondo de un modal y, si es así, corta el evento antes de
 * que lleguen los `onClick` de React que cerrarían el modal. No requiere tocar
 * cada modal.
 *
 * Un fondo se considera "de modal" si ocupa toda la pantalla (`inset-0`) y:
 *  - tiene un velo de color semitransparente (bg-black/50, bg-brand-900/50...), o
 *  - es el contenedor que centra el panel (`flex` + `justify-center`) sin ser opaco.
 * Los capturadores transparentes de los dropdowns no cumplen ninguna de las dos,
 * así que siguen cerrándose normal. Para permitir cerrar por fuera en un caso
 * concreto, añadir `data-backdrop-close` al fondo.
 */

const SCRIM = /(?:^|\s)bg-(?:black|slate-900|gray-900|neutral-900|zinc-900|brand-900)\/(\d+)(?:\s|$)/;
const OPAQUE = /(?:^|\s)bg-(?:card|background|popover|white)(?:\s|$)/;

function isModalBackdrop(el: Element): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.hasAttribute("data-backdrop-close")) return false;
  const cls = el.getAttribute("class") ?? "";
  if (!/(?:^|\s)inset-0(?:\s|$)/.test(cls)) return false;
  if (!/(?:^|\s)(?:fixed|absolute)(?:\s|$)/.test(cls)) return false;
  const scrim = cls.match(SCRIM);
  if (scrim) return Number(scrim[1]) <= 60;
  if (OPAQUE.test(cls)) return false;
  return /(?:^|\s)flex(?:\s|$)/.test(cls) && /(?:^|\s)justify-center(?:\s|$)/.test(cls);
}

/** Busca el panel del modal: hijo o hermano posterior del fondo, que no sea otro fondo. */
function findPanel(backdrop: HTMLElement): HTMLElement | null {
  const pick = (nodes: Element[]): HTMLElement | null => {
    for (const n of nodes) {
      if (!(n instanceof HTMLElement)) continue;
      const r = n.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (isModalBackdrop(n)) {
        const inner = pick(Array.from(n.children));
        if (inner) return inner;
        continue;
      }
      return n;
    }
    return null;
  };
  const inside = pick(Array.from(backdrop.children));
  if (inside) return inside;
  const siblings: Element[] = [];
  for (let s = backdrop.nextElementSibling; s; s = s.nextElementSibling) siblings.push(s);
  return pick(siblings) ?? pick(Array.from(backdrop.parentElement?.children ?? []).filter((c) => c !== backdrop));
}

const running = new WeakSet<HTMLElement>();

function bump(panel: HTMLElement) {
  if (running.has(panel)) return;
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  running.add(panel);
  const anim = panel.animate(
    [
      { transform: "scale(1)", offset: 0 },
      { transform: "scale(1.025)", offset: 0.35 },
      { transform: "scale(0.992)", offset: 0.7 },
      { transform: "scale(1)", offset: 1 },
    ],
    { duration: 320, easing: "cubic-bezier(0.22, 1, 0.36, 1)" },
  );
  const done = () => running.delete(panel);
  anim.onfinish = done;
  anim.oncancel = done;
}

export function installModalBackdropGuard() {
  document.addEventListener(
    "click",
    (e) => {
      const target = e.target;
      if (!(target instanceof Element) || !isModalBackdrop(target)) return;
      e.stopPropagation();
      e.preventDefault();
      const panel = findPanel(target as HTMLElement);
      if (panel) bump(panel);
    },
    true,
  );
}
