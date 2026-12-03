import { createContext, useContext, useEffect, type ReactNode } from "react";
import logo from "@/assets/logo-metrichat.svg";
import logoDark from "@/assets/logo-metrichat-dark.svg";
import icon from "@/assets/icono-metrichat.svg";

/**
 * Marca de la aplicación. Vive en el código: para cambiar nombre, título o
 * logos se edita este archivo (y los assets en `src/assets`).
 */
export interface Branding {
  name: string;
  title: string;
  /** Logo horizontal completo (header, login). */
  logoUrl: string;
  /** Variante para fondos oscuros. */
  logoDarkUrl: string;
  /** Ícono/isotipo cuadrado. */
  iconUrl: string;
  /** Favicon (null = se respeta el del index.html). */
  faviconUrl: string | null;
}

export const BRANDING: Branding = {
  name: "Metri.chat",
  title: "Metri.chat | Reach further, connect better",
  logoUrl: logo,
  logoDarkUrl: logoDark,
  iconUrl: icon,
  faviconUrl: null,
};

const BrandingContext = createContext<Branding>(BRANDING);

export function BrandingProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    document.title = BRANDING.title;
  }, []);

  return (
    <BrandingContext.Provider value={BRANDING}>
      {children}
    </BrandingContext.Provider>
  );
}

export function useBranding(): Branding {
  return useContext(BrandingContext);
}
