import { BadgeCheck, Building2, LogIn, Phone, QrCode, Settings2, ShieldCheck, Smartphone, type LucideIcon } from "lucide-react";
import { WhatsAppIcon } from "@/components/ChannelIcons";
import type { ConnectionMode } from "../../whatsapp/useWhatsAppSignup";
import { NameField } from "../NameField";
import { Callout, HowTo, WizardIntro } from "../guide";
import { WizardActions } from "../WizardShell";

const WINDOW_STEPS: Record<ConnectionMode, Array<{ Icon: LucideIcon; text: string }>> = {
  api: [
    { Icon: LogIn, text: "Inicia sesión con tu cuenta de Facebook o de Meta Business Suite y acepta los permisos." },
    { Icon: Phone, text: "Escribe el número y verifícalo con el código que te llega por SMS o por llamada." },
    { Icon: Building2, text: "Elige o crea tu portafolio comercial y tu cuenta de WhatsApp Business." },
    { Icon: BadgeCheck, text: "Revisa los permisos y pulsa «Finalizar». La ventana se cierra sola." },
  ],
  coexistence: [
    { Icon: LogIn, text: "Inicia sesión con tu cuenta de Facebook o de Meta Business Suite y acepta los permisos." },
    { Icon: Phone, text: "Escribe el número de tu app WhatsApp Business. Meta detecta que ya está en la app y sigue el proceso de coexistencia." },
    { Icon: Building2, text: "Confirma que el perfil que aparece es el de tu negocio y elige o crea tu portafolio comercial." },
    { Icon: QrCode, text: "Escanea el código QR desde la app WhatsApp Business. Meta también envía un mensaje con el enlace a ese número." },
    { Icon: Settings2, text: "Confirma el nombre de la cuenta, elige la zona horaria y acepta los términos." },
    { Icon: Smartphone, text: "En la app, decide si compartes el historial de tus chats." },
  ],
};

export function ConnectStep({
  mode,
  name,
  onName,
  configured,
  ready,
  connecting,
  error,
  onBack,
  onConnect,
}: {
  mode: ConnectionMode;
  name: string;
  onName: (v: string) => void;
  configured: boolean;
  ready: boolean;
  connecting: boolean;
  error: string | null;
  onBack: () => void;
  onConnect: () => void;
}) {
  return (
    <div className="space-y-5">
      <WizardIntro
        Icon={WhatsAppIcon}
        color="text-green-600"
        bg="bg-green-50 dark:bg-green-500/15"
        title="Conecta tu número con Meta"
        description={
          mode === "coexistence"
            ? "Vas a vincular el número de tu app WhatsApp Business. Lo haces en una ventana de Meta, donde tus datos están protegidos: nosotros nunca vemos tu contraseña."
            : "Vas a autorizar tu número nuevo en una ventana de Meta, donde tus datos están protegidos: nosotros nunca vemos tu contraseña."
        }
      />

      <NameField value={name} onChange={onName} placeholder="Ventas WhatsApp" example="Soporte, Ventas, Atención al cliente" />

      <HowTo title="Qué vas a ver en la ventana de Meta" steps={WINDOW_STEPS[mode]} />

      <Callout title="Antes de pulsar el botón">
        <p>Permite las ventanas emergentes para este sitio. Si tu navegador bloquea la de Meta, no podrás continuar.</p>
        <p>No la cierres hasta ver «Finalizar»: si la cierras, el canal no se crea.</p>
      </Callout>

      {ready && !configured && (
        <Callout tone="warn" title="Falta configurar la integración con Meta">
          <p>El servidor no tiene los datos de la aplicación de Meta. Pide a un administrador que revise la configuración de WhatsApp.</p>
        </Callout>
      )}

      {error && (
        <Callout tone="warn" title="No se pudo conectar">
          <p>{error}</p>
        </Callout>
      )}

      <div className="flex items-start gap-2 text-[11px] text-muted-foreground">
        <ShieldCheck className="h-3.5 w-3.5 mt-0.5 shrink-0" />
        <span>El canal se crea solo cuando Meta confirma la conexión, así no quedan canales a medias si cancelas.</span>
      </div>

      <WizardActions
        onBack={onBack}
        onNext={onConnect}
        nextLabel="Conectar con Meta"
        nextDisabled={!name.trim() || !configured}
        busy={connecting}
        busyLabel="Conectando..."
      />
    </div>
  );
}
