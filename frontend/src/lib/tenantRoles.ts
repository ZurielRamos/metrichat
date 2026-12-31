/** Nombre visible del rol dentro de una cuenta. */
export function tenantRoleLabel(role: string | undefined | null): string {
  switch (role) {
    case "owner":
      return "Propietario";
    case "admin":
      return "Administrador";
    case "support":
      return "Soporte";
    case "viewer":
      return "Solo lectura";
    default:
      return "Agente";
  }
}
