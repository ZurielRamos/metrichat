import icon from "@/assets/icono-metrichat.svg";

/**
 * Loader de pantalla completa que muestra el isotipo de Metri.chat "latiendo".
 * Se usa como fallback de <Suspense> mientras se cargan los chunks de ruta.
 */
export function AppLoader() {
  return (
    <div className="flex h-screen w-full items-center justify-center bg-card">
      <style>{`
        @keyframes smarter-heartbeat {
          0%, 100% { transform: scale(1); opacity: 1; }
          25%      { transform: scale(1.12); opacity: 0.85; }
          50%      { transform: scale(0.96); opacity: 1; }
          75%      { transform: scale(1.06); opacity: 0.9; }
        }
        @keyframes smarter-glow {
          0%, 100% { opacity: 0.15; transform: scale(0.9); }
          50%      { opacity: 0.35; transform: scale(1.25); }
        }
        @media (prefers-reduced-motion: reduce) {
          .smarter-loader-icon { animation: none !important; }
          .smarter-loader-glow { animation: none !important; }
        }
      `}</style>

      <div className="relative flex items-center justify-center">
        {/* Halo suave detrás del isotipo */}
        <div
          className="smarter-loader-glow absolute h-24 w-24 rounded-full"
          style={{
            background:
              "radial-gradient(circle, var(--color-brand-500, #7479cb) 0%, transparent 70%)",
            animation: "smarter-glow 1.6s ease-in-out infinite",
          }}
          aria-hidden="true"
        />

        {/* Isotipo de Metri.chat */}
        <img
          src={icon}
          alt="Cargando"
          width={64}
          height={64}
          className="smarter-loader-icon relative"
          style={{
            animation: "smarter-heartbeat 1.6s ease-in-out infinite",
            transformOrigin: "center",
          }}
        />
      </div>
    </div>
  );
}
