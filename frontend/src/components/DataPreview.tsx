import { FileSpreadsheet, Columns, Rows3 } from "lucide-react";

interface DataPreviewProps {
  headers: string[];
  preview: Record<string, string>[];
  totalRows: number;
}

export function DataPreview({ headers, preview, totalRows }: DataPreviewProps) {
  return (
    <div className="flex flex-col h-full">
      {/* Info bar */}
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-50 text-accent-600 dark:bg-accent-500/15 dark:text-accent-400">
            <FileSpreadsheet className="h-4 w-4" />
          </div>
          <div>
            <h3 className="text-base font-extrabold text-foreground tracking-tight">Vista previa del archivo</h3>
            <p className="text-xs text-muted-foreground">Verifica que los datos se cargaron correctamente antes de continuar</p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Rows3 className="h-3.5 w-3.5" />
            <span><strong className="text-foreground">{totalRows.toLocaleString()}</strong> filas</span>
          </div>
          <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Columns className="h-3.5 w-3.5" />
            <span><strong className="text-foreground">{headers.length}</strong> columnas</span>
          </div>
          <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700 dark:bg-brand-700/40 dark:text-brand-100">
            Mostrando {preview.length} de {totalRows.toLocaleString()}
          </span>
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 min-h-0 overflow-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 z-10">
            <tr className="border-b border-border bg-muted">
              <th className="px-3 py-2.5 text-left text-[11px] font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap w-10">#</th>
              {headers.map((header) => (
                <th
                  key={header}
                  className="px-3 py-2.5 text-left text-[11px] font-semibold text-muted-foreground uppercase tracking-wider whitespace-nowrap"
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {preview.map((row, idx) => (
              <tr
                key={idx}
                className="border-b border-gray-50 hover:bg-brand-50/30 transition-colors"
              >
                <td className="px-3 py-2 text-[11px] text-muted-foreground font-mono">{idx + 1}</td>
                {headers.map((header) => (
                  <td
                    key={header}
                    className="px-3 py-2 whitespace-nowrap text-foreground text-[13px]"
                  >
                    {row[header] || <span className="text-muted-foreground">—</span>}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
