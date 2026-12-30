import { Outlet } from "react-router-dom";

/**
 * Marco del módulo Empresas. Cada página dibuja su propia banda de título,
 * igual que Contactos.
 */
export function EmpresasLayout() {
  return (
    <div className="h-full flex flex-col overflow-hidden">
      <Outlet />
    </div>
  );
}
