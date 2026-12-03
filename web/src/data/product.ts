// Megamenú de Producto: etapas del ciclo comercial y las funciones de cada una.

export type ProductItem = { slug: string; name: string; desc: string; icon: string; href: string };
export type ProductGroup = {
  slug: string;
  name: string;
  icon: string;
  tagline: string;
  items: ProductItem[];
  featured: { il: string; d: string; href: string };
};

export const PRODUCT: ProductGroup[] = [
  {
    slug: "capta",
    name: "Capta",
    icon: "target",
    tagline: "Recibe a cada interesado, venga de donde venga",
    items: [
      { slug: "bandeja-omnicanal", name: "Bandeja omnicanal", desc: "WhatsApp, Instagram, Messenger, SMS y email en un solo lugar.", icon: "chat", href: "/producto/bandeja-omnicanal/" },
      { slug: "formularios-qr", name: "Formularios y QR", desc: "Captura leads desde tu web, un QR o el link de tus redes.", icon: "mail", href: "/producto/formularios-qr/" },
      { slug: "chat-widget", name: "Chat widget para tu web", desc: "Un chat embebible que crea el contacto y abre la conversación.", icon: "monitor", href: "/producto/chat-widget/" },
    ],
    featured: { il: "inbox", d: "Todos los canales llegan a una sola bandeja, con responsable asignado y el historial del contacto al lado.", href: "/producto/bandeja-omnicanal/" },
  },
  {
    slug: "automatiza",
    name: "Automatiza",
    icon: "bot",
    tagline: "Que la plataforma trabaje mientras tu equipo descansa",
    items: [
      { slug: "bots-ia", name: "Bots con IA", desc: "Responden 24/7, capturan datos y pasan a una persona cuando hace falta.", icon: "bot", href: "/producto/bots-ia/" },
      { slug: "flujos-conversacion", name: "Flujos de conversación", desc: "Diseña el recorrido del cliente con pasos, condiciones y acciones.", icon: "rocket", href: "/producto/flujos-conversacion/" },
      { slug: "campanas-masivas", name: "Campañas masivas", desc: "WhatsApp, SMS, email y llamadas, segmentadas y programadas.", icon: "megaphone", href: "/producto/campanas-masivas/" },
      { slug: "plantillas-whatsapp", name: "Plantillas de WhatsApp", desc: "Plantillas aprobadas por Meta con variables del CRM.", icon: "phone", href: "/producto/plantillas-whatsapp/" },
    ],
    featured: { il: "bot24", d: "Un agente virtual que responde, cualifica y agenda a cualquier hora, con el tono de tu marca.", href: "/producto/bots-ia/" },
  },
  {
    slug: "escala",
    name: "Escala",
    icon: "rocket",
    tagline: "Organiza tu base y crece sin perder el control",
    items: [
      { slug: "crm-pipeline", name: "CRM y pipeline", desc: "Etapas de venta, lead scoring, etiquetas y campos personalizados.", icon: "users", href: "/producto/crm-pipeline/" },
      { slug: "importacion-masiva", name: "Importación masiva", desc: "Sube archivos con cientos de miles de filas, sin duplicados.", icon: "sparkle", href: "/producto/importacion-masiva/" },
      { slug: "equipos-asignacion", name: "Equipos y asignación", desc: "Reparte conversaciones entre agentes y equipos.", icon: "team", href: "/producto/equipos-asignacion/" },
      { slug: "api-integraciones", name: "API e integraciones", desc: "REST API, webhooks y conexión con WooCommerce.", icon: "plug", href: "/producto/api-integraciones/" },
    ],
    featured: { il: "pipeline", d: "Pasa cada lead por tu embudo y mide en qué etapa se queda, con tareas y avisos para tu equipo.", href: "/producto/crm-pipeline/" },
  },
  {
    slug: "analiza",
    name: "Analiza",
    icon: "chart",
    tagline: "Sabe qué funciona y deja de adivinar",
    items: [
      { slug: "atribucion-conversiones", name: "Atribución de conversiones", desc: "Envía eventos a Meta, Google y TikTok y mide el retorno real.", icon: "target", href: "/producto/atribucion-conversiones/" },
      { slug: "reportes-campanas", name: "Reportes de campañas", desc: "Mensajes entregados, leídos, respondidos y fallidos.", icon: "chart", href: "/producto/reportes-campanas/" },
      { slug: "historial-contacto", name: "Historial del contacto", desc: "Cada anuncio, formulario, campaña y compra en una línea de tiempo.", icon: "user", href: "/producto/historial-contacto/" },
    ],
    featured: { il: "attrib", d: "Conecta tus anuncios con las ventas y descubre qué campaña genera cada cliente.", href: "/producto/atribucion-conversiones/" },
  },
];
