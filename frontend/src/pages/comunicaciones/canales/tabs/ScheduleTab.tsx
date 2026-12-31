import { useState, useEffect } from "react";
import { Loader2, Save, CheckCircle2, Clock } from "lucide-react";
import { api } from "@/services/api";
import { DetailBody, Pill, SectionCard, btnPrimary, inputBase } from "@/components/ui/module-ui";

interface DaySchedule {
  enabled: boolean;
  start: string;
  end: string;
}

interface Schedule {
  [key: string]: DaySchedule;
}

const DAYS = [
  { key: "lunes", label: "Lunes" },
  { key: "martes", label: "Martes" },
  { key: "miercoles", label: "Miércoles" },
  { key: "jueves", label: "Jueves" },
  { key: "viernes", label: "Viernes" },
  { key: "sabado", label: "Sábado" },
  { key: "domingo", label: "Domingo" },
  { key: "festivos", label: "Festivos" },
];

const DEFAULT_SCHEDULE: Schedule = {
  lunes: { enabled: true, start: "08:00", end: "18:00" },
  martes: { enabled: true, start: "08:00", end: "18:00" },
  miercoles: { enabled: true, start: "08:00", end: "18:00" },
  jueves: { enabled: true, start: "08:00", end: "18:00" },
  viernes: { enabled: true, start: "08:00", end: "18:00" },
  sabado: { enabled: false, start: "09:00", end: "13:00" },
  domingo: { enabled: false, start: "09:00", end: "13:00" },
  festivos: { enabled: false, start: "09:00", end: "13:00" },
};

export function ScheduleTab({ inboxId }: { inboxId: string }) {
  const [schedule, setSchedule] = useState<Schedule>(DEFAULT_SCHEDULE);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    api.get(`/chats/inboxes/${inboxId}`)
      .then(({ data }) => {
        if (data.metadata?.schedule) {
          setSchedule({ ...DEFAULT_SCHEDULE, ...data.metadata.schedule });
        }
      })
      .finally(() => setLoading(false));
  }, [inboxId]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const { data: inbox } = await api.get(`/chats/inboxes/${inboxId}`);
      await api.put(`/chats/inboxes/${inboxId}`, {
        metadata: { ...inbox.metadata, schedule },
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 2000);
    } catch {} finally { setSaving(false); }
  };

  const toggleDay = (day: string) => {
    setSchedule((prev) => ({ ...prev, [day]: { ...prev[day], enabled: !prev[day].enabled } }));
    setSaved(false);
  };

  const updateTime = (day: string, field: "start" | "end", value: string) => {
    setSchedule((prev) => ({ ...prev, [day]: { ...prev[day], [field]: value } }));
    setSaved(false);
  };

  if (loading) return <div className="flex flex-1 items-center justify-center"><Loader2 className="h-5 w-5 animate-spin text-brand-500" /></div>;
  return (
    <DetailBody>
      <SectionCard
        title="Horarios de atención"
        description="Cuándo el canal está disponible para recibir y responder mensajes."
        icon={Clock}
        action={
          <button type="button" onClick={handleSave} disabled={saving} className={btnPrimary}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : saved ? <CheckCircle2 className="h-4 w-4" /> : <Save className="h-4 w-4" />}
            {saved ? "Guardado" : "Guardar"}
          </button>
        }
      >
        <div className="space-y-2">
          {DAYS.map(({ key, label }) => {
            const day = schedule[key];
            const isFestivo = key === "festivos";
            return (
              <div
                key={key}
                className={`flex flex-wrap items-center gap-3 rounded-2xl border px-4 py-3 transition-colors ${day.enabled ? "border-border bg-card" : "border-border bg-muted/40"} ${isFestivo ? "mt-4 border-amber-200 dark:border-amber-500/30" : ""}`}
              >
                <button
                  type="button"
                  role="switch"
                  aria-checked={day.enabled}
                  aria-label={`${label}: ${day.enabled ? "abierto" : "cerrado"}`}
                  onClick={() => toggleDay(key)}
                  className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${day.enabled ? "bg-brand-600" : "bg-gray-300 dark:bg-gray-600"}`}
                >
                  <span className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-sm transition-transform ${day.enabled ? "translate-x-6" : "translate-x-1"}`} />
                </button>
                <span className={`w-24 shrink-0 text-sm font-bold ${isFestivo ? "text-amber-700 dark:text-amber-400" : day.enabled ? "text-foreground" : "text-muted-foreground"}`}>{label}</span>
                {day.enabled ? (
                  <div className="flex flex-1 items-center gap-2">
                    <input type="time" value={day.start} onChange={(e) => updateTime(key, "start", e.target.value)} className={`${inputBase} w-32 py-2`} />
                    <span className="text-sm text-muted-foreground">a</span>
                    <input type="time" value={day.end} onChange={(e) => updateTime(key, "end", e.target.value)} className={`${inputBase} w-32 py-2`} />
                  </div>
                ) : (
                  <Pill>Cerrado</Pill>
                )}
              </div>
            );
          })}
        </div>
        <p className="mt-5 rounded-2xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-800 dark:border-sky-500/25 dark:bg-sky-500/10 dark:text-sky-300">
          Fuera de horario, los mensajes entrantes se guardan, pero no se avisa a los agentes hasta que empiece el siguiente horario.
        </p>
      </SectionCard>
    </DetailBody>
  );
}
