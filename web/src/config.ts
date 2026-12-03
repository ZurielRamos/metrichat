// Ajustar antes de publicar.
export const SITE = {
  name: "Metri.chat",
  demoUrl: "https://calendly.com/metrichat/demo",
  loginUrl: "https://app.metri.chat",
  whatsappUrl: "https://wa.me/0000000000",
  email: "soporte@strategee.us",
};

// Precios por usuario. La base es el precio de 1 mes; los demás períodos aplican un factor.
// Factor = 1 - descuento. El de 6 meses (0.8) deja el Básico en $20, igual que Kommo, y los
// factores de 9, 12 y 24 meses conservan la misma escala relativa de Kommo.
export const PRICING = {
  // Referencia para mostrar COP. Ajustar al tipo de cambio real o a la moneda de facturación.
  copPerUsd: 3513.4,
  // Período seleccionado al cargar la página.
  defaultMonths: 6,
  periods: [
    { months: 3, label: "3 meses", factor: 0.9 }, // trimestral (supuesto: 10%)
    { months: 6, label: "6 meses", factor: 0.8 },
    { months: 9, label: "9 meses", factor: 0.712 },
    { months: 12, label: "1 año", factor: 0.668 },
  ],
  plans: [
    { id: "basico", name: "Básico", desc: "Para equipos pequeños que buscan funciones de IA básicas", credits: 3000, monthly: 25 },
    { id: "avanzado", name: "Avanzado", desc: "Para equipos en desarrollo que buscan automatizar con IA", credits: 10000, monthly: 57 },
    { id: "pro", name: "Pro", desc: "Para equipos consolidados que implementan IA avanzada", credits: 25000, monthly: 99, popular: true, perks: ["Implementación y acompañamiento incluidos", "Soporte prioritario"] },
  ],
};
