import type { ElementType, ReactNode } from "react";

/**
 * Estado vacío del panel de detalle (nada seleccionado): icono en tono de acento, título y
 * descripción. Lo usan las vistas de lista + detalle (chat, canales, campañas, plantillas, flujos).
 */
export function EmptyPanel({ icon: Icon, title, description, children }: { icon: ElementType; title: string; description?: string; children?: ReactNode }) {
  return (
    <div className="flex flex-1 items-center justify-center bg-muted/20 p-6">
      <div className="max-w-sm text-center">
        <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl bg-accent-50 text-accent-600 shadow-sm dark:bg-accent-500/15 dark:text-accent-400">
          <Icon className="h-9 w-9" />
        </div>
        <h2 className="mt-5 text-lg font-extrabold tracking-tight text-foreground">{title}</h2>
        {description && <p className="mt-1 text-sm text-muted-foreground">{description}</p>}
        {children}
      </div>
    </div>
  );
}
