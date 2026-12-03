// Contenido de cada página /producto/<slug>/. La agrupación sale de data/product.ts.

export type Feature = {
  slug: string;
  il: string;
  il2: string;
  h: string;
  hl: string;
  sub: string;
  chips: [string, string];
  how: { t: string; d: string }[];
  benefits: { t: string; d: string; icon: string }[];
  includes: string[];
  faq: { q: string; a: string }[];
  industries: string[];
};

export const FEATURE_PAGES: Feature[] = [
  {
    slug: "bandeja-omnicanal", il: "inbox", il2: "chat",
    h: "Todos tus canales de chat en una sola bandeja", hl: "una sola bandeja",
    sub: "Atiende WhatsApp, Instagram, Messenger, SMS y email desde un mismo lugar, con la ficha del contacto al lado y cada conversación asignada a quien corresponde.",
    chips: ["Nuevo mensaje · WhatsApp", "Asignado a Mateo"],
    how: [
      { t: "Conecta tus canales", d: "Vinculamos tu WhatsApp Business API, Instagram, Messenger y demás canales a la plataforma, por ti." },
      { t: "Las conversaciones llegan ordenadas", d: "Cada mensaje entra a la bandeja con el contacto, el canal y su historial." },
      { t: "Asigna, etiqueta y responde", d: "Reparte chats entre agentes y equipos, usa etiquetas y filtros por canal, y responde con texto, archivos, imágenes o plantillas." },
      { t: "Pasa del chat a la venta", d: "Desde el mismo chat ves el perfil del CRM, sus campañas y su score." },
    ],
    benefits: [
      { t: "Nada se pierde", d: "Un solo lugar para todos los mensajes, sin saltar entre apps.", icon: "chat" },
      { t: "Cada chat con responsable", d: "Asignación a agentes y equipos para que nadie responda dos veces.", icon: "team" },
      { t: "Contexto completo", d: "La ficha del CRM aparece junto al chat, con historial y etiquetas.", icon: "users" },
      { t: "Respuesta más rápida", d: "Filtros, etiquetas y plantillas para atender en menos pasos.", icon: "rocket" },
    ],
    includes: ["WhatsApp Business API oficial", "Instagram y Messenger", "SMS y email", "Asignación a agentes y equipos", "Etiquetas y filtros por canal", "Envío de archivos, imágenes y plantillas"],
    faq: [
      { q: "¿Necesito la API oficial de WhatsApp?", a: "Sí. Te ayudamos a conectar tu número a la API oficial de WhatsApp Business como parte de la implementación." },
      { q: "¿Pueden varios agentes atender a la vez?", a: "Sí. Cada conversación se asigna a un agente o a un equipo, y todos ven lo que les corresponde." },
      { q: "¿Puedo ver el historial del contacto sin salir del chat?", a: "Sí. El panel lateral muestra la ficha del CRM con sus datos, etiquetas y actividad." },
    ],
    industries: ["ecommerce", "salud", "inmobiliarias"],
  },
  {
    slug: "formularios-qr", il: "form", il2: "pipeline",
    h: "Convierte cada visita en un contacto con un formulario", hl: "en un contacto",
    sub: "Crea formularios públicos para tu web, un QR o el link de tus redes. Quien lo llena entra al CRM y se abre una conversación para dar seguimiento al instante.",
    chips: ["Lead nuevo · formulario", "Conversación abierta"],
    how: [
      { t: "Diseña tu formulario", d: "Elige los campos que necesitas, incluidos los personalizados de tu industria." },
      { t: "Compártelo donde quieras", d: "Ponlo en tu web o en una landing, comparte el link en tus redes o conviértelo en un QR." },
      { t: "El contacto entra al CRM", d: "Cada respuesta crea o actualiza el contacto, sin duplicados." },
      { t: "Se abre el chat", d: "Se inicia una conversación para que tu equipo o tu bot den seguimiento de inmediato." },
    ],
    benefits: [
      { t: "Leads sin digitar", d: "Los datos llegan directo al CRM, sin pasar por hojas de cálculo.", icon: "mail" },
      { t: "Seguimiento inmediato", d: "La conversación se abre sola, mientras el interés está caliente.", icon: "sparkle" },
      { t: "Funciona en cualquier lugar", d: "Web, QR impreso, redes sociales o anuncios: el mismo formulario.", icon: "plug" },
      { t: "Datos que sirven", d: "Campos personalizados y etiquetas para segmentar desde el primer día.", icon: "target" },
    ],
    includes: ["Link público de cada formulario", "Úsalo en QR, web o redes sociales", "Campos personalizados", "Creación o actualización del contacto", "Conversación abierta automáticamente", "Etiquetas para segmentar"],
    faq: [
      { q: "¿Qué pasa si la persona ya existe en mi base?", a: "El contacto se actualiza en lugar de duplicarse." },
      { q: "¿Puedo usar el formulario en mi sitio web?", a: "Sí. Cada formulario tiene un link público: puedes ponerlo en tu web, compartirlo en redes o convertirlo en un QR." },
      { q: "¿Quién atiende a quien llena el formulario?", a: "Tu equipo o tu bot, según cómo lo configuremos contigo." },
    ],
    industries: ["constructoras", "centros-deportivos", "universidades"],
  },
  {
    slug: "chat-widget", il: "widget", il2: "chat",
    h: "Un chat en tu sitio web que convierte visitas en conversaciones", hl: "convierte visitas en conversaciones",
    sub: "Añade un widget de chat a tu web con el estilo de tu marca. Cada visitante que escribe se vuelve un contacto en tu CRM y su conversación llega a la bandeja.",
    chips: ["Visitante escribe", "Contacto creado"],
    how: [
      { t: "Personaliza el widget", d: "Define colores, mensaje de bienvenida y los datos que quieres pedir." },
      { t: "Pega un código en tu web", d: "Copias un fragmento y el chat aparece en tu sitio." },
      { t: "Las conversaciones llegan a tu bandeja", d: "Tu equipo o tu bot responde desde la misma bandeja omnicanal." },
      { t: "El visitante queda en el CRM", d: "Sus datos y su conversación se guardan para futuros seguimientos." },
    ],
    benefits: [
      { t: "Atiende a quien ya te visita", d: "Responde justo cuando alguien tiene la duda.", icon: "chat" },
      { t: "Con la imagen de tu marca", d: "Colores y mensajes adaptados a tu sitio.", icon: "heart" },
      { t: "Sin perder el contacto", d: "Quien escribe queda guardado en el CRM.", icon: "users" },
      { t: "Un solo equipo", d: "El mismo equipo atiende web y redes en una sola bandeja.", icon: "team" },
    ],
    includes: ["Widget embebible con un fragmento de código", "Colores y mensajes personalizables", "Creación automática del contacto", "Respuesta de bots o agentes", "Misma bandeja que tus otros canales", "Historial de la conversación"],
    faq: [
      { q: "¿Debo programar algo?", a: "No. Solo pegas un fragmento de código en tu sitio, y nuestro equipo te acompaña si lo necesitas." },
      { q: "¿Puede responder un bot?", a: "Sí. Puedes dejar que el bot atienda y pase a una persona cuando haga falta." },
      { q: "¿Funciona en cualquier sitio web?", a: "Funciona en los sitios donde puedas añadir un fragmento de código." },
    ],
    industries: ["ecommerce", "software-saas", "agencias-marketing"],
  },
  {
    slug: "bots-ia", il: "bot24", il2: "chat",
    h: "Un agente de IA que atiende y vende por ti, 24/7", hl: "atiende y vende por ti",
    sub: "Configura un bot con la voz de tu marca que responde con tu base de conocimiento, captura datos, cualifica leads y pasa a una persona en el momento justo. Sin código.",
    chips: ["Lead cualificado · 82", "Pasa a un asesor"],
    how: [
      { t: "Cuéntale a tu bot quién es", d: "Defines nombre, tono, idioma y límites: qué puede y qué no puede hacer." },
      { t: "Dale tu conocimiento", d: "Carga preguntas frecuentes y documentos para que responda con información real de tu negocio." },
      { t: "Conéctalo a tus sistemas", d: "Puede consultar precios, stock o el estado de un pedido en tus sistemas." },
      { t: "Pasa a una persona", d: "Cuando el cliente lo pide o el caso lo requiere, transfiere al asesor con toda la conversación." },
    ],
    benefits: [
      { t: "Atención 24/7", d: "Responde de noche, fines de semana y festivos.", icon: "bot" },
      { t: "Leads cualificados", d: "Captura datos y puntúa cada contacto antes de pasarlo a ventas.", icon: "target" },
      { t: "Menos trabajo repetitivo", d: "Resuelve las preguntas frecuentes sin intervención humana.", icon: "sparkle" },
      { t: "Siempre bajo control", d: "Horarios, límites y transferencia a humanos definidos por ti.", icon: "shield" },
    ],
    includes: ["Personalidad, tono e idioma configurables", "Base de conocimiento propia", "Captura de nombre, email, teléfono y datos personalizados", "Consulta de precios, stock o pedidos", "Scoring automático de leads", "Transferencia a un agente humano"],
    faq: [
      { q: "¿Con qué modelos de IA funciona?", a: "Puede usar modelos como GPT, Claude o Gemini como motor, según lo que configuremos contigo." },
      { q: "¿El bot puede equivocarse?", a: "Responde con tu base de conocimiento y tiene límites definidos. Siempre puede pasar la conversación a una persona." },
      { q: "¿Necesito saber programar?", a: "No. Se configura en lenguaje natural y nuestro equipo te acompaña." },
    ],
    industries: ["inmobiliarias", "universidades", "restaurantes"],
  },
  {
    slug: "flujos-conversacion", il: "flow", il2: "chat",
    h: "Diseña el recorrido de tus clientes paso a paso", hl: "paso a paso",
    sub: "Arma flujos de conversación con un editor visual: haz preguntas, aplica condiciones, consulta sistemas externos y decide qué hacer según cada respuesta.",
    chips: ["Condición cumplida", "Petición a tu API"],
    how: [
      { t: "Elige cómo empieza", d: "Define qué mensaje o evento inicia el flujo." },
      { t: "Arma los pasos", d: "Combina preguntas, mensajes, condiciones y acciones en un lienzo visual." },
      { t: "Conecta con tus sistemas", d: "Usa peticiones a tu API para consultar datos y guardar la respuesta en el contacto." },
      { t: "Prueba y publica", d: "Pruebas el flujo antes de activarlo y lo ajustas con datos reales." },
    ],
    benefits: [
      { t: "Procesos claros", d: "Cada cliente sigue el camino correcto sin depender de una persona.", icon: "rocket" },
      { t: "Decisiones por respuesta", d: "Condiciones que cambian el camino según lo que dice el cliente.", icon: "target" },
      { t: "Conectado a tu negocio", d: "Consulta tu API y usa la respuesta dentro de la conversación.", icon: "plug" },
      { t: "Fácil de ajustar", d: "Edita el flujo en el lienzo, sin tocar código.", icon: "sparkle" },
    ],
    includes: ["Editor visual de flujos", "Preguntas con captura de datos", "Condiciones y ramas", "Peticiones a tu API con prueba", "Guardado de respuestas en el contacto", "Combinación con agentes de IA"],
    faq: [
      { q: "¿Cuál es la diferencia con un bot de IA?", a: "El flujo sigue pasos que tú defines; el bot de IA conversa con más libertad. Puedes combinarlos." },
      { q: "¿Puedo probar un flujo antes de publicarlo?", a: "Sí, puedes probarlo y revisar lo que hace cada paso." },
      { q: "¿Necesito un desarrollador?", a: "Para flujos simples no. Para conectarlo a tu API te acompañamos." },
    ],
    industries: ["servicios-financieros", "ecommerce", "turismo-hoteles"],
  },
  {
    slug: "campanas-masivas", il: "megaphone", il2: "report",
    h: "Envía el mensaje correcto a la persona correcta", hl: "la persona correcta",
    sub: "Lanza campañas por WhatsApp, SMS, email y llamadas a audiencias segmentadas, personalizadas con los datos del CRM, y mide cada envío.",
    chips: ["Audiencia segmentada", "Programada · lunes 9:00"],
    how: [
      { t: "Elige el canal", d: "WhatsApp, SMS, email o llamada con texto a voz." },
      { t: "Define tu audiencia", d: "Combina reglas como ciudad, score, canal o última actividad y ve cuántos contactos coinciden en tiempo real." },
      { t: "Personaliza y programa", d: "Inserta variables del CRM, como el nombre o la ciudad, y elige fecha y hora." },
      { t: "Mide cada mensaje", d: "Revisa quién recibió, leyó, respondió o falló, mensaje por mensaje." },
    ],
    benefits: [
      { t: "Segmentación precisa", d: "Cada persona recibe lo que le interesa.", icon: "target" },
      { t: "Personalización real", d: "Variables del CRM en cada mensaje.", icon: "user" },
      { t: "Muchos canales", d: "WhatsApp, SMS, email y llamadas desde una sola herramienta.", icon: "megaphone" },
      { t: "Resultados medibles", d: "Seguimiento individual de cada envío.", icon: "chart" },
    ],
    includes: ["WhatsApp, SMS, email y llamadas", "Segmentos con reglas combinables", "Conteo de audiencia en tiempo real", "Variables del CRM", "Programación de fecha y hora", "Procesamiento por lotes y seguimiento"],
    faq: [
      { q: "¿Puedo enviar volúmenes grandes?", a: "Sí. Las campañas se procesan por lotes y cada mensaje se rastrea individualmente." },
      { q: "¿Qué canales incluyen?", a: "WhatsApp, SMS, email y llamadas con texto a voz." },
      { q: "¿Puedo programar el envío?", a: "Sí. Eliges fecha y hora y la plataforma se encarga del resto." },
    ],
    industries: ["tiendas-retail", "servicios-financieros", "centros-deportivos"],
  },
  {
    slug: "plantillas-whatsapp", il: "template", il2: "megaphone",
    h: "Plantillas de WhatsApp aprobadas, con datos de tu CRM", hl: "aprobadas",
    sub: "Crea las plantillas que Meta exige para escribir primero a tus clientes, con variables que se llenan solas con el nombre, la ciudad o cualquier dato del contacto.",
    chips: ["Aprobada por Meta", "Variable · nombre"],
    how: [
      { t: "Redacta tu plantilla", d: "Escribe el mensaje e indica dónde van las variables." },
      { t: "Envíala a aprobación", d: "La enviamos a Meta para su revisión." },
      { t: "Mapea las variables al CRM", d: "Cada variable se conecta con un campo del contacto." },
      { t: "Úsala en campañas y flujos", d: "Una vez aprobada, la usas en envíos masivos o automáticos." },
    ],
    benefits: [
      { t: "Cumples las reglas de Meta", d: "Solo usas plantillas aprobadas para iniciar conversaciones.", icon: "shield" },
      { t: "Mensajes personales", d: "El nombre y otros datos se completan automáticamente.", icon: "user" },
      { t: "Reutilizables", d: "La misma plantilla sirve para campañas y automatizaciones.", icon: "rocket" },
      { t: "Todo en un lugar", d: "Crea, revisa su estado y úsalas desde la plataforma.", icon: "check" },
    ],
    includes: ["Creación y gestión de plantillas", "Envío a aprobación de Meta", "Variables conectadas al CRM", "Uso en campañas y flujos", "Estado de aprobación visible", "Plantillas de marketing y de autenticación"],
    faq: [
      { q: "¿Por qué necesito plantillas?", a: "WhatsApp exige plantillas aprobadas para escribir primero a un cliente fuera de la ventana de conversación." },
      { q: "¿Cuánto tarda la aprobación?", a: "La decide Meta. Te ayudamos a redactar para evitar rechazos." },
      { q: "¿Puedo usar variables?", a: "Sí, y las conectas con los campos de tu CRM." },
    ],
    industries: ["salud", "ecommerce", "servicios-financieros"],
  },
  {
    slug: "crm-pipeline", il: "pipeline", il2: "growth",
    h: "Un CRM que sigue cada contacto hasta la venta", hl: "hasta la venta",
    sub: "Organiza tus contactos con campos personalizados, etiquetas y un pipeline visual. Prioriza con lead scoring y ve toda la actividad de cada persona.",
    chips: ["Score 82 · caliente", "Etapa: negociación"],
    how: [
      { t: "Define tus etapas", d: "Crea el pipeline que refleja tu proceso de venta." },
      { t: "Enriquece cada contacto", d: "Campos personalizados, etiquetas y datos que llegan desde chats, formularios e importaciones." },
      { t: "Prioriza con scoring", d: "El lead scoring te muestra a quién atender primero." },
      { t: "Segmenta y actúa", d: "Crea segmentos avanzados y lánzales campañas directamente." },
    ],
    benefits: [
      { t: "Visión completa", d: "Todo lo que pasó con un contacto, en un solo lugar.", icon: "users" },
      { t: "Prioridades claras", d: "El scoring señala los leads más calientes.", icon: "target" },
      { t: "Se adapta a tu negocio", d: "Campos y etapas personalizados.", icon: "sparkle" },
      { t: "Listo para campañas", d: "Segmentos avanzados conectados con tus envíos.", icon: "megaphone" },
    ],
    includes: ["Pipeline visual por etapas", "Lead scoring", "Más de 40 campos por contacto", "Campos personalizados", "Etiquetas y segmentación avanzada", "Historial y notas por contacto"],
    faq: [
      { q: "¿Puedo adaptar los campos a mi industria?", a: "Sí. Además de los campos base, puedes crear campos personalizados." },
      { q: "¿El CRM se conecta con el chat?", a: "Sí. La ficha del contacto aparece junto a la conversación y se actualiza con lo que pasa en el chat." },
      { q: "¿Sirve para bases grandes?", a: "Sí. Está pensado para bases grandes, con importación masiva y segmentación avanzada." },
    ],
    industries: ["inmobiliarias", "universidades", "automotriz"],
  },
  {
    slug: "importacion-masiva", il: "import", il2: "pipeline",
    h: "Importa tu base completa, limpia y sin duplicados", hl: "sin duplicados",
    sub: "Sube archivos de Excel o CSV, mapea las columnas y deja que la plataforma detecte duplicados y actualice solo lo que cambió. Lo que antes tomaba horas, ahora toma minutos.",
    chips: ["Duplicados detectados", "Solo se actualiza lo que cambió"],
    how: [
      { t: "Sube tu archivo", d: "Excel o CSV con tus contactos." },
      { t: "Mapea las columnas", d: "El sistema propone el mapeo automático y tú lo ajustas." },
      { t: "Detecta duplicados", d: "Se identifican contactos repetidos antes de guardar." },
      { t: "Actualiza solo lo necesario", d: "Los registros existentes se actualizan y los nuevos se crean, sin repetir ni perder datos." },
    ],
    benefits: [
      { t: "Horas ahorradas", d: "Importar deja de ser un proceso manual.", icon: "sparkle" },
      { t: "Base limpia", d: "Sin contactos repetidos ni datos perdidos.", icon: "check" },
      { t: "Cargas recurrentes", d: "Funciona para archivos diarios o periódicos.", icon: "calendar" },
      { t: "Listo para segmentar", d: "Los campos llegan ordenados y listos para usar.", icon: "target" },
    ],
    includes: ["Archivos Excel y CSV", "Mapeo automático de columnas", "Detección de duplicados", "Actualización de registros existentes", "Pensado para volúmenes grandes", "Campos personalizados"],
    faq: [
      { q: "¿Qué formatos acepta?", a: "Excel y CSV." },
      { q: "¿Qué pasa con los contactos que ya existen?", a: "Se actualizan solo los datos que cambiaron, sin crear registros repetidos." },
      { q: "¿Puedo importar archivos muy grandes?", a: "Sí. La importación está pensada para bases con cientos de miles de registros." },
    ],
    industries: ["tiendas-retail", "universidades", "servicios-financieros"],
  },
  {
    slug: "equipos-asignacion", il: "team", il2: "inbox",
    h: "Cada conversación con su responsable, cada equipo con su bandeja", hl: "su responsable",
    sub: "Organiza a tus agentes en equipos, reparte las conversaciones y deja que cada persona vea solo lo que le corresponde.",
    chips: ["Asignado a Julia", "Equipo: Ventas"],
    how: [
      { t: "Crea tus equipos", d: "Ventas, soporte, cobranza o los que necesites." },
      { t: "Invita a tus agentes", d: "Cada persona recibe su acceso y su rol." },
      { t: "Asigna conversaciones", d: "A un agente o a un equipo, directamente desde la bandeja." },
      { t: "Supervisa el trabajo", d: "Filtra por equipo, canal o etiqueta y ve qué está pendiente." },
    ],
    benefits: [
      { t: "Orden en la atención", d: "Nadie responde dos veces ni deja un chat sin dueño.", icon: "team" },
      { t: "Cada quien lo suyo", d: "Cada agente ve las conversaciones de su equipo.", icon: "user" },
      { t: "Escala con tu equipo", d: "Agrega agentes y equipos sin desordenar la operación.", icon: "rocket" },
      { t: "Visibilidad", d: "Filtros y etiquetas para saber qué falta por atender.", icon: "chart" },
    ],
    includes: ["Equipos y agentes", "Asignación manual", "Roles por usuario", "Bandeja por equipo", "Etiquetas y filtros", "Invitaciones por email"],
    faq: [
      { q: "¿Cuántos agentes puedo tener?", a: "Depende de tu plan: los precios son por usuario." },
      { q: "¿Puedo tener equipos distintos por área?", a: "Sí, por ejemplo ventas, soporte o cobranza." },
      { q: "¿Cada agente ve todos los chats?", a: "No. Cada uno ve lo que le corresponde según su equipo y permisos." },
    ],
    industries: ["agencias-marketing", "servicios-financieros", "restaurantes"],
  },
  {
    slug: "api-integraciones", il: "api", il2: "ecommerce",
    h: "Conecta Metri.chat con el resto de tu operación", hl: "el resto de tu operación",
    sub: "Usa nuestra API REST y los webhooks en tiempo real para enviar y recibir datos, y conecta tu tienda WooCommerce sin escribir código.",
    chips: ["Webhook recibido", "Pedido sincronizado"],
    how: [
      { t: "Genera tu acceso", d: "Creas una llave de API desde la plataforma." },
      { t: "Envía y consulta datos", d: "Crea contactos, envía mensajes y consulta información con la API REST documentada." },
      { t: "Recibe eventos en tiempo real", d: "Configura webhooks para enterarte al instante de mensajes y cambios." },
      { t: "Conecta tu tienda", d: "Con WooCommerce, los pedidos disparan notificaciones automáticas." },
    ],
    benefits: [
      { t: "Documentada", d: "API REST con referencia para tu equipo técnico.", icon: "monitor" },
      { t: "En tiempo real", d: "Webhooks que avisan en el momento en que pasa algo.", icon: "sparkle" },
      { t: "Integra tu tienda", d: "WooCommerce conectado para pedidos y carritos.", icon: "store" },
      { t: "Sin atarte", d: "Tus datos fluyen hacia tu ERP, CRM o software.", icon: "plug" },
    ],
    includes: ["API REST documentada", "Webhooks en tiempo real", "Integración con WooCommerce", "Formularios públicos", "Chat widget embebible", "Eventos de conversión hacia Meta, Google y TikTok"],
    faq: [
      { q: "¿Dónde veo la documentación?", a: "Dentro de la plataforma hay una referencia de la API para tu equipo técnico." },
      { q: "¿Puedo conectar mi ERP?", a: "Sí, con la API y los webhooks, y te acompañamos en la integración." },
      { q: "¿Funciona con otras tiendas además de WooCommerce?", a: "Con la API puedes conectar otras plataformas. WooCommerce tiene integración lista." },
    ],
    industries: ["ecommerce", "software-saas", "servicios-financieros"],
  },
  {
    slug: "atribucion-conversiones", il: "attrib", il2: "growth",
    h: "Sabe qué anuncio genera cada venta", hl: "cada venta",
    sub: "Conecta Meta Ads, Google Ads y TikTok y envía los eventos de conversión de forma automática, para que tus plataformas optimicen con datos reales.",
    chips: ["Evento enviado · Meta", "Venta atribuida"],
    how: [
      { t: "Conecta tus plataformas", d: "Meta, Google y TikTok quedan vinculados a tu cuenta." },
      { t: "Rastrea el origen del lead", d: "Cada contacto guarda el anuncio o campaña de donde llegó." },
      { t: "Registra la conversión", d: "Cuando el contacto compra o avanza de etapa, se genera el evento." },
      { t: "Envía el evento", d: "La plataforma lo envía por API de conversiones para que el anuncio aprenda." },
    ],
    benefits: [
      { t: "Inversión medible", d: "Ves qué campañas generan ventas, no solo clics.", icon: "chart" },
      { t: "Mejores anuncios", d: "Las plataformas optimizan con conversiones reales.", icon: "target" },
      { t: "Menos desperdicio", d: "Deja de invertir en lo que no vende.", icon: "sparkle" },
      { t: "Todo automático", d: "Sin cargar eventos a mano.", icon: "rocket" },
    ],
    includes: ["Meta Ads (API de conversiones)", "Google Ads", "TikTok Ads", "Origen de cada lead", "Eventos por etapa del pipeline", "Línea de tiempo de cada contacto"],
    faq: [
      { q: "¿Qué es la API de conversiones?", a: "Es la forma en que Meta y otras plataformas reciben las conversiones directamente de tu sistema, sin depender solo del navegador." },
      { q: "¿Puedo medir ventas que ocurren por WhatsApp?", a: "Sí. Cuando el contacto compra, el evento se asocia a su origen." },
      { q: "¿Funciona con mi tienda en WordPress?", a: "Contamos con un plugin para WordPress que envía conversiones. Te ayudamos a instalarlo." },
    ],
    industries: ["ecommerce", "centros-deportivos", "automotriz"],
  },
  {
    slug: "reportes-campanas", il: "report", il2: "megaphone",
    h: "Mide cada campaña mensaje por mensaje", hl: "mensaje por mensaje",
    sub: "Mira cuántos mensajes se entregaron, leyeron, respondieron o fallaron, y entiende qué audiencias y canales funcionan mejor.",
    chips: ["Entregado y leído", "Respondió"],
    how: [
      { t: "Lanza tu campaña", d: "Elige canal, audiencia y mensaje, y prográmala." },
      { t: "Cada mensaje se rastrea", d: "Se registra su estado: enviado, entregado, leído o fallido." },
      { t: "Revisa el resultado", d: "Un panel por campaña con totales y detalle por contacto." },
      { t: "Ajusta y repite", d: "Usa lo aprendido para afinar mensaje, audiencia y horario." },
    ],
    benefits: [
      { t: "Claridad", d: "Sabes exactamente qué pasó con cada envío.", icon: "chart" },
      { t: "Detalle por contacto", d: "Revisa el estado individual de cada mensaje.", icon: "user" },
      { t: "Mejora continua", d: "Compara campañas y repite lo que funciona.", icon: "rocket" },
      { t: "Resultados que se explican", d: "Ideal para mostrar avances a tu equipo o a tus clientes.", icon: "monitor" },
    ],
    includes: ["Estados: enviado, entregado, leído y fallido", "Detalle por contacto", "Historial de envíos", "Respuestas a la campaña", "Comparación entre campañas"],
    faq: [
      { q: "¿Veo el estado de cada mensaje?", a: "Sí. Cada envío se registra de forma individual." },
      { q: "¿Qué hago con los mensajes fallidos?", a: "Puedes revisar el motivo y volver a contactar a esas personas con otra campaña." },
      { q: "¿Sirve para agencias?", a: "Sí. Los reportes permiten explicar qué pasó con cada campaña a tus clientes." },
    ],
    industries: ["agencias-marketing", "tiendas-retail", "universidades"],
  },
  {
    slug: "historial-contacto", il: "timeline", il2: "pipeline",
    h: "La historia completa de cada cliente en una línea de tiempo", hl: "una línea de tiempo",
    sub: "Mira de dónde llegó, qué formulario llenó, qué campañas recibió, qué respondió y cuándo compró. Todo el contexto, antes de escribirle.",
    chips: ["Llegó por Meta Ads", "Compró · hace 2 días"],
    how: [
      { t: "Se registra todo automáticamente", d: "Chats, formularios, campañas y notas quedan asociados al contacto." },
      { t: "Ordenado cronológicamente", d: "Una línea de tiempo muestra cada interacción." },
      { t: "Contexto antes de responder", d: "Tu equipo ve la historia mientras conversa." },
      { t: "Decisiones con datos", d: "Entiende el recorrido que lleva a la venta." },
    ],
    benefits: [
      { t: "Conoces a tu cliente", d: "Todo su recorrido, sin buscar en varias herramientas.", icon: "users" },
      { t: "Atención personalizada", d: "Respondes con contexto, no desde cero.", icon: "heart" },
      { t: "Menos repeticiones", d: "El cliente no tiene que explicar su caso otra vez.", icon: "check" },
      { t: "Recorrido trazable", d: "De la primera visita a la venta.", icon: "target" },
    ],
    includes: ["Línea de tiempo por contacto", "Conversaciones y notas", "Formularios llenados", "Campañas recibidas", "Origen del lead", "Etiquetas y cambios de etapa"],
    faq: [
      { q: "¿Qué se registra en el historial?", a: "Conversaciones, formularios, campañas recibidas, notas y el origen del contacto." },
      { q: "¿Lo ve todo mi equipo?", a: "Lo ven los agentes con acceso al contacto, según sus permisos." },
      { q: "¿Sirve para medir ventas?", a: "Sí. Te permite ver el recorrido completo hasta la compra y conectarlo con la atribución." },
    ],
    industries: ["servicios-financieros", "automotriz", "inmobiliarias"],
  },
];
