import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Building2 } from "lucide-react";
import { CONTACT_ROLE_LABELS, companiesApi, type ContactCompany } from "@/services/companies";
import { TypeBadge } from "./shared";

interface Props {
  slug: string;
  tenantId: string;
  recordId: string;
}

/**
 * Empresas a las que está vinculado un contacto, para la ficha del contacto.
 * Solo lectura: los vínculos se gestionan desde la ficha de la empresa. Si no
 * hay ninguna, no ocupa espacio.
 */
export function ContactCompanies({ slug, tenantId, recordId }: Props) {
  const [items, setItems] = useState<ContactCompany[]>([]);

  useEffect(() => {
    let alive = true;
    companiesApi
      .byContact(tenantId, recordId)
      .then((data) => alive && setItems(data))
      .catch(() => alive && setItems([]));
    return () => {
      alive = false;
    };
  }, [tenantId, recordId]);

  if (items.length === 0) return null;

  return (
    <section className="rounded-3xl border border-border bg-card p-6 shadow-sm">
      <h2 className="mb-4 flex items-center gap-2.5 text-base font-extrabold text-foreground">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
          <Building2 className="h-4 w-4" />
        </span>
        Empresas
      </h2>
      <ul className="divide-y divide-border">
        {items.map((c) => (
          <li key={c.linkId} className="flex items-center justify-between gap-3 py-2">
            <Link to={`/${slug}/empresas/${c.id}`} className="min-w-0">
              <span className="block truncate text-sm font-medium text-foreground hover:underline">{c.name}</span>
              <span className="block truncate text-xs text-muted-foreground">
                {[CONTACT_ROLE_LABELS[c.role], c.city].filter(Boolean).join(" · ")}
              </span>
            </Link>
            <TypeBadge type={c.type} />
          </li>
        ))}
      </ul>
    </section>
  );
}
