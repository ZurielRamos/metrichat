import { useEffect, useState } from "react";
import { CheckCircle2, Clock, Loader2, Wifi, XCircle } from "lucide-react";
import { api } from "@/services/api";

interface DnsRecord {
  type: string;
  name: string;
  value: string;
  purpose: string;
  valid?: boolean;
}

/** Registros DNS que hay que publicar para el dominio del remitente, y su verificación. */
export function EmailDomainPanel({ inboxId, domain, refreshKey = 0, onVerified }: { inboxId: string; domain: string; refreshKey?: number; onVerified?: (verified: boolean) => void }) {
  const [records, setRecords] = useState<DnsRecord[]>([]);
  const [verifying, setVerifying] = useState(false);
  const [result, setResult] = useState<{ verified: boolean; results?: any[] } | null>(null);

  const loadRecords = async () => {
    try {
      const { data } = await api.get(`/email-config/inbox/${inboxId}/dns-records`);
      if (data?.records) setRecords(data.records);
    } catch {
      /* sin registros todavía */
    }
  };

  useEffect(() => {
    if (domain) loadRecords();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inboxId, domain, refreshKey]);

  const verify = async () => {
    setVerifying(true);
    setResult(null);
    try {
      const { data } = await api.post(`/email-config/inbox/${inboxId}/verify`);
      setResult(data);
      await loadRecords();
      onVerified?.(!!data.verified);
    } catch {
      setResult({ verified: false, results: [{ record: "Error", status: "error", detail: "No se pudo verificar" }] });
    } finally {
      setVerifying(false);
    }
  };

  if (!domain) return <p className="text-[11px] text-muted-foreground">Guarda el remitente para ver los registros DNS requeridos.</p>;

  return (
    <div className="border border-border rounded-2xl p-4">
      <div className="flex items-start justify-between gap-3 mb-2">
        <div>
          <h3 className="text-xs font-extrabold text-foreground tracking-tight">Registros DNS para: <span className="text-red-600">{domain}</span></h3>
          <p className="text-[10px] text-muted-foreground mt-0.5">Agrega estos registros en tu proveedor de DNS para verificar tu dominio.</p>
        </div>
        <button
          type="button"
          onClick={verify}
          disabled={verifying}
          className="flex items-center gap-1.5 px-4 py-1.5 rounded-full border border-red-300 dark:border-red-500/40 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-500/10 text-xs font-semibold disabled:opacity-50 shrink-0"
        >
          {verifying ? <Loader2 className="h-3 w-3 animate-spin" /> : <Wifi className="h-3 w-3" />}
          Verificar dominio
        </button>
      </div>

      {records.length > 0 ? (
        <div className="space-y-2">
          {records.map((record, idx) => (
            <div key={idx} className={`p-2.5 rounded-lg border text-[11px] ${record.valid ? "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/25" : "bg-muted border-border"}`}>
              <div className="flex items-center justify-between mb-1">
                <span className="font-medium text-foreground">{record.type}</span>
                {record.valid !== undefined && (
                  <span className={`flex items-center gap-1 text-[10px] font-medium ${record.valid ? "text-green-600" : "text-amber-600"}`}>
                    {record.valid ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                    {record.valid ? "Verificado" : "Pendiente"}
                  </span>
                )}
              </div>
              <div className="text-muted-foreground"><span className="font-medium">Name:</span> {record.name}</div>
              <div className="text-muted-foreground break-all"><span className="font-medium">Value:</span> {record.value}</div>
              {record.purpose && <div className="text-muted-foreground mt-1">{record.purpose}</div>}
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-muted-foreground">Cargando registros…</p>
      )}

      {result && (
        <div className={`mt-3 p-2.5 rounded-lg border text-xs ${result.verified ? "bg-green-50 dark:bg-green-500/10 border-green-200 dark:border-green-500/25 text-green-700 dark:text-green-300" : "bg-amber-50 dark:bg-amber-500/10 border-amber-200 dark:border-amber-500/25 text-amber-700 dark:text-amber-300"}`}>
          {result.verified ? (
            <div className="flex items-center gap-1.5"><CheckCircle2 className="h-3 w-3" /> Dominio verificado correctamente</div>
          ) : (
            <div>
              <div className="flex items-center gap-1.5 mb-1"><XCircle className="h-3 w-3" /> Dominio no verificado</div>
              {result.results?.map((r: any, i: number) => (
                <div key={i} className="ml-4 flex items-center gap-1 text-[10px]">
                  {r.status === "ok" ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
                  {r.record}{r.status === "ok" ? "" : `: ${r.detail || "pendiente"}`}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
