/**
 * Módulos de la cuenta, en el orden en que aparecen en la navegación. Todas las cuentas
 * tienen todos los módulos.
 */
export interface ModuleDef {
  key: string;
  label: string;
  description: string;
  /** Ruta relativa al slug (sin el slash inicial). Vacío = dashboard raíz. */
  path: string;
}

export const TENANT_MODULES: ModuleDef[] = [
  {
    key: "dashboard",
    label: "Dashboard",
    description: "Panel principal con métricas de la cuenta",
    path: "",
  },
  {
    key: "comunicaciones",
    label: "Comunicaciones",
    description: "Conversaciones, campañas, canales, plantillas y flujos",
    path: "comunicaciones",
  },
  {
    key: "contactos",
    label: "Contactos",
    description: "CRM de contactos",
    path: "clients",
  },
  {
    key: "companies",
    label: "Empresas",
    description: "Empresas y establecimientos, con sucursales y contactos vinculados",
    path: "empresas",
  },
  {
    key: "automatizaciones",
    label: "Automatizaciones",
    description: "Canvas de flujos automatizados con disparadores e integraciones",
    path: "automatizaciones",
  },
];
