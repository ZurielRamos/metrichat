// Industrias del menú y de las landings. Cada "item" genera /industrias/<slug>/.
// "chat": [quién, texto]. "in" = cliente, "out" = negocio (bot o agente).

export type Use = { t: string; d: string; il: string };
export type Pain = { p: string; s: string };
export type Industry = {
  slug: string;
  name: string;
  il: string;
  h: string;
  hl: string;
  sub: string;
  biz: string;
  chat: [("in" | "out"), string][];
  result: string;
  pains: Pain[];
  uses: Use[];
  features: string[];
};
export type Category = {
  slug: string;
  name: string;
  icon: string;
  featured: { d: string; il: string };
  items: Industry[];
};

export const FEATURES: Record<string, { icon: string; t: string; d: string }> = {
  inbox: { icon: "chat", t: "Bandeja omnicanal", d: "WhatsApp, Instagram, Messenger, SMS y email en un solo lugar, con responsable asignado." },
  bots: { icon: "bot", t: "Bots con IA", d: "Atienden 24/7, capturan datos y pasan a una persona cuando hace falta." },
  campaigns: { icon: "megaphone", t: "Campañas y recordatorios", d: "Mensajes masivos y automáticos, segmentados y medibles." },
  crm: { icon: "users", t: "CRM y pipeline", d: "Historial de cada contacto, etapas de venta, etiquetas y scoring." },
  attribution: { icon: "target", t: "Atribución de ventas", d: "Sabe qué anuncio o campaña generó cada lead y cada venta." },
  forms: { icon: "mail", t: "Formularios y widgets", d: "Captura leads desde tu web, un QR o el link de tus redes." },
  api: { icon: "plug", t: "API e integraciones", d: "Conecta tu tienda, tu ERP o tu software con webhooks en tiempo real." },
};

export const CATEGORIES: Category[] = [
  {
    slug: "belleza-bienestar",
    name: "Belleza y bienestar",
    icon: "heart",
    featured: { d: "Agenda citas desde WhatsApp e Instagram y reduce las inasistencias con recordatorios automáticos.", il: "calendar" },
    items: [
      {
        slug: "belleza", name: "Belleza", il: "beauty",
        h: "Llena tu agenda de citas, sin contestar mensajes a mano", hl: "Llena tu agenda",
        sub: "Salones, barberías y spas reciben reservas por WhatsApp e Instagram. El bot ofrece horarios, confirma la cita y envía recordatorios para que nadie falte.",
        biz: "Studio Aura",
        chat: [["in", "Hola, ¿tienen cita para corte y barba el sábado?"], ["out", "¡Hola! Sí, el sábado tengo 10:00, 11:30 y 3:00 pm. ¿Cuál prefieres?"], ["in", "11:30 por favor"], ["out", "Listo, quedó tu cita el sábado a las 11:30. Te recordaré un día antes."]],
        result: "Cita agendada · sáb 11:30",
        pains: [
          { p: "Los mensajes de Instagram y WhatsApp se pierden entre chats personales", s: "Todas las consultas llegan a una sola bandeja, con responsable asignado." },
          { p: "Las citas se agendan a mano y hay cancelaciones de último minuto", s: "El bot propone horarios, confirma y envía recordatorios automáticos." },
          { p: "No sabes qué clientes vuelven ni cuáles dejaron de venir", s: "El CRM guarda su historial y activa campañas de reactivación." },
        ],
        uses: [
          { t: "Reservas por chat", d: "El cliente elige servicio y horario sin esperar respuesta.", il: "calendar" },
          { t: "Recordatorios y reprogramación", d: "Un mensaje el día anterior, con opción de confirmar o cambiar.", il: "bot24" },
          { t: "Promociones segmentadas", d: "Ofertas por tipo de servicio o fecha de la última visita.", il: "megaphone" },
        ],
        features: ["inbox", "bots", "campaigns", "crm"],
      },
      {
        slug: "salud", name: "Salud", il: "health",
        h: "Confirma citas y atiende pacientes sin saturar la recepción", hl: "sin saturar la recepción",
        sub: "Clínicas, consultorios y centros odontológicos resuelven dudas, agendan y confirman citas por WhatsApp. El equipo se enfoca en los pacientes que sí necesitan una persona.",
        biz: "Clínica Lumen",
        chat: [["in", "Buenas tardes, necesito una cita con dermatología"], ["out", "Con gusto. Tengo el martes 9:00 am o el jueves 4:00 pm. ¿Cuál te sirve?"], ["in", "El jueves"], ["out", "Agendada: jueves 4:00 pm. Mañana te escribo para confirmar."]],
        result: "Cita confirmada · jue 4:00 pm",
        pains: [
          { p: "La recepción contesta llamadas y chats todo el día", s: "El bot responde horarios, precios y disponibilidad, y agenda solo." },
          { p: "Pacientes que no llegan a la cita", s: "Recordatorios automáticos con opción de confirmar o reprogramar." },
          { p: "Controles y seguimientos que se olvidan", s: "Campañas de control según el último servicio del paciente." },
        ],
        uses: [
          { t: "Agenda por chat", d: "El paciente elige especialidad y horario, y la cita queda registrada.", il: "calendar" },
          { t: "Recordatorios y confirmación", d: "Un mensaje el día anterior reduce las citas perdidas.", il: "bot24" },
          { t: "Seguimiento y controles", d: "Avisa cuando toca revisión, vacuna o limpieza.", il: "megaphone" },
        ],
        features: ["inbox", "bots", "campaigns", "crm"],
      },
      {
        slug: "bienestar-entretenimiento", name: "Bienestar y entretenimiento", il: "calendar",
        h: "Vende más cupos, clases y experiencias por chat", hl: "por chat",
        sub: "Spas, estudios de yoga, parques y espacios de eventos convierten consultas en reservas. Comparte horarios, precios y disponibilidad en el momento.",
        biz: "Zen Studio",
        chat: [["in", "Hola, ¿qué clases tienen mañana?"], ["out", "Mañana: yoga 7:00 am, pilates 12:00 m y meditación 6:00 pm. ¿Reservo un cupo?"], ["in", "Yoga, por favor"], ["out", "¡Listo! Cupo reservado para yoga a las 7:00 am."]],
        result: "Cupo reservado · yoga 7:00 am",
        pains: [
          { p: "Preguntas repetidas sobre horarios y precios", s: "El bot responde al instante y comparte tu oferta de experiencias." },
          { p: "Cupos vacíos en horas valle", s: "Campañas segmentadas llenan esos horarios con ofertas puntuales." },
          { p: "Clientes que compran una vez y no vuelven", s: "Recordatorios y ofertas de recompra según su última visita." },
        ],
        uses: [
          { t: "Reservas y venta de cupos", d: "Reserva en el chat con la disponibilidad al día.", il: "calendar" },
          { t: "Promociones para horas valle", d: "Segmenta por interés y envía la oferta justa.", il: "megaphone" },
          { t: "Comunidad y membresías", d: "Renovaciones, bienvenidas y avisos de nuevas actividades.", il: "growth" },
        ],
        features: ["inbox", "bots", "campaigns", "forms"],
      },
      {
        slug: "centros-deportivos", name: "Centros deportivos", il: "fitness",
        h: "Más socios inscritos y menos bajas en tu gimnasio", hl: "Más socios inscritos",
        sub: "Gimnasios, academias y clubes capturan interesados desde redes, agendan clases de prueba y recuerdan renovaciones antes de que el socio se vaya.",
        biz: "FitZone",
        chat: [["in", "Hola, ¿cuánto cuesta la mensualidad?"], ["out", "Tenemos planes mensuales y trimestrales, y una clase de prueba gratis. ¿La agendamos?"], ["in", "Sí, el miércoles en la tarde"], ["out", "Perfecto, miércoles 5:00 pm. Te esperamos con ropa cómoda."]],
        result: "Clase de prueba agendada",
        pains: [
          { p: "Leads de Instagram que nadie contacta a tiempo", s: "El bot responde al momento y agenda la clase de prueba." },
          { p: "Socios que no renuevan y se pierden sin aviso", s: "Recordatorios de vencimiento y ofertas de renovación automáticas." },
          { p: "No sabes qué campaña trae socios", s: "Atribución por anuncio: ves qué inversión genera inscripciones." },
        ],
        uses: [
          { t: "Clases de prueba", d: "Captura al interesado y agéndalo en un solo mensaje.", il: "calendar" },
          { t: "Renovaciones y reactivación", d: "Avisa antes del vencimiento y recupera socios inactivos.", il: "megaphone" },
          { t: "Medición de campañas", d: "Conecta Meta Ads y mide las inscripciones por anuncio.", il: "attrib" },
        ],
        features: ["inbox", "bots", "campaigns", "attribution"],
      },
    ],
  },
  {
    slug: "retail-ecommerce",
    name: "Retail y ecommerce",
    icon: "store",
    featured: { d: "Recupera carritos abandonados, avisa cada envío y mide qué anuncio genera cada venta.", il: "ecommerce" },
    items: [
      {
        slug: "ecommerce", name: "E-commerce", il: "ecommerce",
        h: "Recupera carritos abandonados y vende más por WhatsApp", hl: "vende más por WhatsApp",
        sub: "Conecta tu tienda WooCommerce, avisa cada paso del pedido y atiende dudas antes de que el cliente se vaya. Cada venta queda atribuida a su campaña.",
        biz: "Tienda Nova",
        chat: [["in", "Dejé unos zapatos en el carrito y no pude pagar"], ["out", "¡Hola! Tus zapatos siguen reservados. Aquí tienes el link para pagar en 1 minuto."], ["in", "Gracias, ya pago"], ["out", "¡Pago recibido! Te aviso cuando salga tu pedido."]],
        result: "Venta recuperada",
        pains: [
          { p: "Carritos abandonados que nadie recupera", s: "Mensaje automático por WhatsApp con el link para terminar la compra." },
          { p: "Clientes que preguntan «¿dónde está mi pedido?»", s: "Notificaciones de pago, despacho y entrega sin intervención humana." },
          { p: "No sabes qué anuncio vendió", s: "Eventos de conversión hacia Meta, Google y TikTok Ads." },
        ],
        uses: [
          { t: "Recuperación de carritos", d: "Reactiva la compra con un mensaje a tiempo.", il: "ecommerce" },
          { t: "Notificaciones de pedido", d: "Pago, despacho y entrega avisados por WhatsApp.", il: "inbox" },
          { t: "Atribución de ventas", d: "Conecta tus anuncios y mide el retorno real.", il: "attrib" },
        ],
        features: ["campaigns", "bots", "attribution", "api"],
      },
      {
        slug: "tiendas-retail", name: "Tiendas y retail", il: "store",
        h: "Conecta tu tienda física con el chat y vuelve a vender", hl: "vuelve a vender",
        sub: "Boutiques, ferreterías y cadenas de tiendas atienden consultas de stock, comparten catálogos y avisan promociones a clientes que ya compraron.",
        biz: "Casa Verde",
        chat: [["in", "¿Tienen la chaqueta azul en talla M?"], ["out", "Sí, nos quedan 2 en talla M. ¿Te la separo para pasar hoy?"], ["in", "Sí, paso a las 6"], ["out", "Listo, está separada hasta las 6:00 pm a tu nombre."]],
        result: "Producto apartado",
        pains: [
          { p: "Consultas de stock que saturan al vendedor", s: "El bot revisa disponibilidad y aparta productos." },
          { p: "Clientes que compran una vez y desaparecen", s: "Campañas de recompra segmentadas por producto y fecha de compra." },
          { p: "Promociones masivas que no se miden", s: "Cada envío registra entregados, leídos y respuestas." },
        ],
        uses: [
          { t: "Catálogo y stock por chat", d: "Comparte fotos, precios y disponibilidad al instante.", il: "chat" },
          { t: "Promociones segmentadas", d: "Ofertas para quien compró cierta categoría.", il: "megaphone" },
          { t: "Clientes frecuentes", d: "Historial de compras y etiquetas en el CRM.", il: "pipeline" },
        ],
        features: ["inbox", "bots", "campaigns", "crm"],
      },
      {
        slug: "restaurantes", name: "Restaurantes y delivery", il: "food",
        h: "Recibe pedidos por chat sin perder ninguno en hora pico", hl: "sin perder ninguno",
        sub: "Restaurantes, cafés y cocinas oscuras toman pedidos, confirman direcciones y avisan el estado del domicilio sin un empleado pegado al celular.",
        biz: "Sabor Casero",
        chat: [["in", "Quiero pedir 2 hamburguesas a domicilio"], ["out", "¡Claro! ¿Con papas o ensalada? Y confírmame tu dirección."], ["in", "Con papas. Calle 10 #5-20"], ["out", "Pedido confirmado. Llega en unos 35 minutos."]],
        result: "Pedido enviado a cocina",
        pains: [
          { p: "Pedidos que se pierden en hora pico", s: "El bot toma cada pedido y lo ordena en una sola bandeja." },
          { p: "Errores de dirección y de orden", s: "Confirma los datos con el cliente antes de pasar a cocina." },
          { p: "Clientes que no vuelven a pedir", s: "Promociones y menú del día para quienes ya pidieron." },
        ],
        uses: [
          { t: "Toma de pedidos", d: "Menú, adicionales y dirección en un solo chat.", il: "chat" },
          { t: "Estado del domicilio", d: "Avisa cuando se prepara, sale y llega.", il: "inbox" },
          { t: "Menú del día y promociones", d: "Mensajes programados para la hora del almuerzo.", il: "megaphone" },
        ],
        features: ["inbox", "bots", "campaigns", "crm"],
      },
    ],
  },
  {
    slug: "educacion",
    name: "Educación",
    icon: "cap",
    featured: { d: "Responde dudas de programas, captura interesados y haz seguimiento hasta la matrícula.", il: "education" },
    items: [
      {
        slug: "universidades", name: "Universidades e institutos", il: "education",
        h: "Convierte interesados en matriculados, sin perder ninguno", hl: "matriculados",
        sub: "Resuelve dudas de programas, becas y fechas por WhatsApp, y da seguimiento a cada aspirante hasta que completa su inscripción.",
        biz: "Instituto Andes",
        chat: [["in", "Hola, quiero información de Administración"], ["out", "Con gusto. El programa dura 8 semestres y hay inscripciones abiertas. ¿Te cuento sobre becas?"], ["in", "Sí, por favor"], ["out", "Te envío los requisitos y agendo una llamada con un asesor."]],
        result: "Aspirante registrado",
        pains: [
          { p: "Cientos de consultas iguales en época de inscripciones", s: "El bot responde programas, costos y fechas." },
          { p: "Aspirantes que se enfrían sin seguimiento", s: "Pipeline Lead → Interesado → Inscrito con recordatorios." },
          { p: "No sabes qué campaña trae más matrículas", s: "Seguimiento de conversiones por anuncio y canal." },
        ],
        uses: [
          { t: "Atención de aspirantes", d: "Información de programas 24/7 con tu tono.", il: "bot24" },
          { t: "Seguimiento hasta la matrícula", d: "Etapas, tareas y avisos al asesor.", il: "pipeline" },
          { t: "Campañas de inscripción", d: "Segmenta por programa e interés.", il: "megaphone" },
        ],
        features: ["bots", "crm", "campaigns", "attribution"],
      },
      {
        slug: "cursos-online", name: "Cursos y educación en línea", il: "laptop",
        h: "Vende cursos en línea y acompaña a cada alumno", hl: "acompaña a cada alumno",
        sub: "Captura leads desde anuncios, resuelve objeciones por chat y envía accesos, recordatorios de clase y ofertas de nuevos cursos.",
        biz: "Academia Digital",
        chat: [["in", "Vi el anuncio del curso de diseño. ¿Qué incluye?"], ["out", "Incluye 40 clases en video, certificado y acompañamiento semanal. ¿Te envío el link de inscripción?"], ["in", "Sí"], ["out", "Aquí está. Al pagar recibes tu acceso por WhatsApp."]],
        result: "Inscripción enviada",
        pains: [
          { p: "Leads de anuncios que no compran", s: "Seguimiento automático con respuestas a las objeciones comunes." },
          { p: "Alumnos que abandonan a mitad del curso", s: "Recordatorios y mensajes de motivación programados." },
          { p: "Difícil vender el siguiente curso", s: "Campañas a alumnos según el curso que terminaron." },
        ],
        uses: [
          { t: "Venta consultiva por chat", d: "Resuelve dudas y envía el link de pago.", il: "chat" },
          { t: "Acompañamiento al alumno", d: "Accesos, recordatorios y soporte en un solo canal.", il: "calendar" },
          { t: "Venta cruzada", d: "Ofrece el siguiente curso a quien terminó.", il: "growth" },
        ],
        features: ["bots", "campaigns", "crm", "forms"],
      },
      {
        slug: "academias-idiomas", name: "Academias e idiomas", il: "chat",
        h: "Llena tus grupos y mantén a los alumnos activos", hl: "Llena tus grupos",
        sub: "Academias de idiomas, música y refuerzo escolar agendan clases de prueba, avisan horarios y recuperan alumnos que dejaron de asistir.",
        biz: "English Hub",
        chat: [["in", "Quiero clases de inglés nivel básico"], ["out", "¡Perfecto! Hay grupos lunes y miércoles a las 6:00 pm. ¿Agendo una clase de prueba?"], ["in", "Sí, el lunes"], ["out", "Listo, tu clase de prueba es este lunes a las 6:00 pm."]],
        result: "Clase de prueba agendada",
        pains: [
          { p: "Interesados que preguntan y no vuelven", s: "Seguimiento automático hasta agendar la clase de prueba." },
          { p: "Alumnos que faltan y terminan abandonando", s: "Avisos de clase y mensajes de reactivación." },
          { p: "Mensualidades que se olvidan de pagar", s: "Recordatorios amables de pago por WhatsApp." },
        ],
        uses: [
          { t: "Clases de prueba", d: "Agenda desde el primer mensaje.", il: "calendar" },
          { t: "Avisos de clase y tareas", d: "Horarios y cambios llegan a cada grupo.", il: "inbox" },
          { t: "Cobro de mensualidades", d: "Recordatorios de pago antes del vencimiento.", il: "finance" },
        ],
        features: ["inbox", "bots", "campaigns", "crm"],
      },
    ],
  },
  {
    slug: "bienes-raices",
    name: "Bienes raíces",
    icon: "home",
    featured: { d: "Cualifica compradores 24/7, captura presupuesto y zona, y pásalos al asesor correcto.", il: "realestate" },
    items: [
      {
        slug: "inmobiliarias", name: "Inmobiliarias", il: "realestate",
        h: "Atiende cada interesado en segundos y agenda más visitas", hl: "agenda más visitas",
        sub: "El bot cualifica por presupuesto, zona y tipo de inmueble, y pasa el lead al asesor adecuado con toda la conversación.",
        biz: "Hogar Ideal",
        chat: [["in", "Busco un apartamento de 2 habitaciones en el norte"], ["out", "¡Claro! ¿Cuál es tu presupuesto y para cuándo lo necesitas?"], ["in", "Hasta 400 millones, este trimestre"], ["out", "Perfecto. Te conecto con Laura, asesora de zona norte, para agendar visitas."]],
        result: "Lead cualificado · score 82",
        pains: [
          { p: "Leads de portales que se enfrían en horas", s: "Respuesta inmediata y cualificación automática." },
          { p: "Asesores que pierden tiempo con curiosos", s: "Scoring por presupuesto, zona y urgencia." },
          { p: "Seguimientos que se olvidan", s: "Pipeline con etapas y recordatorios por lead." },
        ],
        uses: [
          { t: "Cualificación 24/7", d: "Captura presupuesto, zona y tipo de inmueble.", il: "bot24" },
          { t: "Asignación al asesor", d: "El lead llega con su historial al asesor de la zona.", il: "team" },
          { t: "Alertas de nuevos inmuebles", d: "Avisa a quien buscaba algo similar.", il: "megaphone" },
        ],
        features: ["bots", "crm", "inbox", "forms"],
      },
      {
        slug: "constructoras", name: "Constructoras y proyectos", il: "building",
        h: "Vende proyectos sobre planos con un seguimiento ordenado", hl: "seguimiento ordenado",
        sub: "Registra a cada interesado de la sala de ventas y de las campañas, comparte planos y avances de obra, y mide qué canal trae cada cotización.",
        biz: "Torres del Valle",
        chat: [["in", "Me interesa el proyecto, ¿qué tipos de apartamento hay?"], ["out", "Hay de 1, 2 y 3 alcobas desde 45 m². ¿Te envío planos y cotización?"], ["in", "Sí, de 2 alcobas"], ["out", "Enviado. ¿Agendamos una visita a la sala de ventas?"]],
        result: "Cotización enviada",
        pains: [
          { p: "Interesados que visitan la sala y no se registran", s: "Formulario o QR en sala que crea el contacto al instante." },
          { p: "Cotizaciones enviadas sin seguimiento", s: "Etapas de negociación con tareas y alertas." },
          { p: "Inversión en publicidad que no se mide", s: "Atribución de cada lead a su campaña." },
        ],
        uses: [
          { t: "Captura en sala y en redes", d: "QR, formularios y anuncios en un solo CRM.", il: "pipeline" },
          { t: "Planos y avances de obra", d: "Comparte documentos y novedades por WhatsApp.", il: "building" },
          { t: "Medición de campañas", d: "Cuánto cuesta cada cotización.", il: "attrib" },
        ],
        features: ["forms", "crm", "campaigns", "attribution"],
      },
      {
        slug: "agentes-independientes", name: "Agentes independientes", il: "team",
        h: "Un asistente que atiende por ti mientras muestras inmuebles", hl: "atiende por ti",
        sub: "Si trabajas solo, el bot contesta, filtra a los curiosos y agenda visitas. Tú solo atiendes a quien está listo para avanzar.",
        biz: "Andrés · Asesor",
        chat: [["in", "¿Sigue disponible el apartamento de Chapinero?"], ["out", "Sí, sigue disponible. ¿Quieres visitarlo esta semana?"], ["in", "El viernes en la tarde"], ["out", "Agendado: viernes 4:00 pm. Te envío la ubicación."]],
        result: "Visita agendada · vie 4:00 pm",
        pains: [
          { p: "Contestas mensajes mientras estás en visitas", s: "El bot responde y filtra por ti." },
          { p: "Pierdes contactos entre chats personales", s: "Todos tus leads en un CRM ordenado." },
          { p: "No sabes a quién llamar primero", s: "Scoring que prioriza los leads más calientes." },
        ],
        uses: [
          { t: "Respuesta inmediata", d: "El interesado recibe información al instante.", il: "bot24" },
          { t: "Agenda de visitas", d: "Horarios disponibles y confirmación automática.", il: "calendar" },
          { t: "Base de clientes propia", d: "Historial y etiquetas de cada contacto.", il: "pipeline" },
        ],
        features: ["bots", "crm", "inbox", "forms"],
      },
    ],
  },
  {
    slug: "servicios-digitales",
    name: "Servicios digitales",
    icon: "monitor",
    featured: { d: "Centraliza a tus clientes, automatiza el onboarding y reporta resultados de cada cuenta.", il: "laptop" },
    items: [
      {
        slug: "agencias-marketing", name: "Agencias de marketing", il: "megaphone",
        h: "Opera las campañas de tus clientes desde un solo lugar", hl: "un solo lugar",
        sub: "Gestiona audiencias, lanza campañas por WhatsApp, SMS y email, y entrega reportes claros de lo que genera cada cliente.",
        biz: "Agencia Pulso",
        chat: [["in", "¿Cómo va la campaña de este mes?"], ["out", "Ya se enviaron todos los mensajes y la mayoría fue leída. Te comparto el reporte."], ["in", "Excelente, ¿repetimos con otro segmento?"], ["out", "Claro, preparo la audiencia y la programo para el lunes."]],
        result: "Campaña programada",
        pains: [
          { p: "Herramientas distintas para cada cliente", s: "Una plataforma con todas las cuentas y canales." },
          { p: "Reportes manuales que consumen horas", s: "Métricas de entrega, lectura y conversión listas." },
          { p: "Difícil probar el impacto en ventas", s: "Atribución de cada lead hasta la venta." },
        ],
        uses: [
          { t: "Campañas multicanal", d: "WhatsApp, SMS, email y llamadas con IA.", il: "megaphone" },
          { t: "Audiencias y segmentos", d: "Reglas combinables y conteo en tiempo real.", il: "pipeline" },
          { t: "Reportes de resultados", d: "Muestra al cliente lo que su inversión genera.", il: "growth" },
        ],
        features: ["campaigns", "crm", "attribution", "api"],
      },
      {
        slug: "software-saas", name: "Software y tecnología", il: "laptop",
        h: "Convierte pruebas gratis en clientes de pago", hl: "clientes de pago",
        sub: "Atiende dudas de producto, acompaña el onboarding por chat y detecta cuentas listas para comprar o a punto de irse.",
        biz: "Cloudly",
        chat: [["in", "Probé la demo pero no sé cómo importar mis contactos"], ["out", "Te ayudo. Sube tu archivo en Contactos → Importar y yo mapeo las columnas."], ["in", "Listo, ya cargó"], ["out", "¡Genial! Cuando quieras te muestro cómo crear tu primera campaña."]],
        result: "Onboarding completado",
        pains: [
          { p: "Usuarios de prueba que se quedan atascados", s: "Mensajes de ayuda en el momento justo del onboarding." },
          { p: "Soporte repetitivo que consume al equipo", s: "El bot responde con tu base de conocimiento." },
          { p: "Cuentas que se enfrían antes de comprar", s: "Seguimiento por etapa y alertas al vendedor." },
        ],
        uses: [
          { t: "Onboarding por chat", d: "Guía paso a paso desde el primer ingreso.", il: "chat" },
          { t: "Soporte con IA", d: "Respuestas con tu documentación y escalamiento humano.", il: "bot24" },
          { t: "Integración con tu producto", d: "API y webhooks para disparar mensajes por eventos.", il: "api" },
        ],
        features: ["bots", "api", "crm", "campaigns"],
      },
      {
        slug: "consultoria", name: "Consultoría y servicios profesionales", il: "growth",
        h: "Convierte consultas en reuniones con clientes calificados", hl: "clientes calificados",
        sub: "Abogados, contadores y consultores califican consultas por chat, agendan reuniones y mantienen el seguimiento de cada propuesta.",
        biz: "Estudio Rivas",
        chat: [["in", "Necesito asesoría para constituir una empresa"], ["out", "Podemos ayudarte. ¿Qué tipo de empresa y en qué ciudad?"], ["in", "SAS, en Medellín"], ["out", "Perfecto. Agendo una reunión con un asesor esta semana."]],
        result: "Reunión agendada",
        pains: [
          { p: "Consultas que llegan por muchos canales", s: "Una bandeja y un CRM con cada caso." },
          { p: "Propuestas enviadas sin seguimiento", s: "Recordatorios y etapas por oportunidad." },
          { p: "Tiempo perdido en consultas que no son para ti", s: "Preguntas de calificación antes de la reunión." },
        ],
        uses: [
          { t: "Calificación de consultas", d: "Filtra por tipo de servicio y urgencia.", il: "bot24" },
          { t: "Agenda de reuniones", d: "Disponibilidad y confirmación automática.", il: "calendar" },
          { t: "Seguimiento de propuestas", d: "Avisos para no dejar enfriar ninguna.", il: "pipeline" },
        ],
        features: ["bots", "crm", "inbox", "forms"],
      },
    ],
  },
  {
    slug: "otras",
    name: "Otras industrias",
    icon: "more",
    featured: { d: "Cobranza, reservas y atención al cliente con la misma plataforma, adaptada a tu operación.", il: "finance" },
    items: [
      {
        slug: "servicios-financieros", name: "Servicios financieros", il: "finance",
        h: "Cobra a tiempo y atiende a tus clientes sin ampliar el equipo", hl: "Cobra a tiempo",
        sub: "Recordatorios de pago, consulta de saldo y seguimiento de créditos por WhatsApp. Respeta horarios y deja trazabilidad de cada mensaje.",
        biz: "Fincrédito",
        chat: [["in", "¿Cuánto debo de mi cuota?"], ["out", "Tu cuota de este mes vence el día 15. ¿Quieres el link de pago?"], ["in", "Sí, gracias"], ["out", "Aquí está tu link de pago seguro. Te confirmo cuando se acredite."]],
        result: "Link de pago enviado",
        pains: [
          { p: "Cartera vencida y llamadas de cobranza costosas", s: "Recordatorios automáticos antes y después del vencimiento." },
          { p: "Clientes que preguntan lo mismo cada mes", s: "Bot de consulta de saldo y cuotas." },
          { p: "Sin trazabilidad de lo que se comunicó", s: "Historial completo de cada contacto y campaña." },
        ],
        uses: [
          { t: "Recordatorios de pago", d: "Segmenta por días de mora y envía el mensaje adecuado.", il: "megaphone" },
          { t: "Consulta de saldo", d: "El cliente se autoatiende a cualquier hora.", il: "bot24" },
          { t: "Captación de créditos", d: "Califica solicitantes y pasa el caso al asesor.", il: "pipeline" },
        ],
        features: ["campaigns", "bots", "crm", "api"],
      },
      {
        slug: "turismo-hoteles", name: "Turismo y hoteles", il: "travel",
        h: "Convierte consultas de viajeros en reservas confirmadas", hl: "reservas confirmadas",
        sub: "Hoteles, agencias y operadores responden en el idioma del viajero, comparten disponibilidad y envían la información previa a la llegada.",
        biz: "Hotel Brisa",
        chat: [["in", "Hola, ¿tienen habitación doble para el 12 de mayo?"], ["out", "Sí, tenemos habitación doble con desayuno. ¿Para cuántas noches?"], ["in", "3 noches"], ["out", "Te envío la tarifa y el link para confirmar tu reserva."]],
        result: "Reserva en proceso",
        pains: [
          { p: "Consultas de viajeros fuera de horario", s: "Bot que responde 24/7 con disponibilidad y tarifas." },
          { p: "Reservas que se caen por falta de seguimiento", s: "Mensajes de seguimiento hasta confirmar." },
          { p: "Información previa a la llegada dispersa", s: "Mensajes automáticos con check-in y recomendaciones." },
        ],
        uses: [
          { t: "Consultas y cotizaciones", d: "Disponibilidad y tarifas en segundos.", il: "chat" },
          { t: "Confirmación y pre-check-in", d: "Envía datos útiles antes de la llegada.", il: "calendar" },
          { t: "Reseñas y recompra", d: "Pide opinión y ofrece la próxima estadía.", il: "megaphone" },
        ],
        features: ["inbox", "bots", "campaigns", "crm"],
      },
      {
        slug: "automotriz", name: "Automotriz", il: "car",
        h: "Convierte curiosos en pruebas de manejo y ventas", hl: "pruebas de manejo",
        sub: "Concesionarios y talleres atienden consultas de modelos, agendan pruebas de manejo y recuerdan los mantenimientos de cada cliente.",
        biz: "AutoPlus",
        chat: [["in", "Quiero información de la SUV 2025"], ["out", "¡Con gusto! Te comparto ficha y colores. ¿Quieres agendar una prueba de manejo?"], ["in", "Sí, el sábado"], ["out", "Agendada: sábado 10:00 am. Un asesor te espera."]],
        result: "Prueba de manejo agendada",
        pains: [
          { p: "Leads de anuncios sin respuesta rápida", s: "Atención inmediata con ficha del vehículo y financiación." },
          { p: "Mantenimientos que nadie recuerda", s: "Recordatorios por kilometraje o por fecha." },
          { p: "No sabes qué campaña vende autos", s: "Atribución de cada lead a su anuncio." },
        ],
        uses: [
          { t: "Fichas y pruebas de manejo", d: "Comparte información y agenda en el chat.", il: "chat" },
          { t: "Postventa y mantenimientos", d: "Recordatorios que traen al cliente al taller.", il: "calendar" },
          { t: "Atribución de campañas", d: "Mide qué inversión genera cada venta.", il: "attrib" },
        ],
        features: ["bots", "crm", "campaigns", "attribution"],
      },
    ],
  },
];

export const ALL_INDUSTRIES = CATEGORIES.flatMap((c) => c.items.map((i) => ({ ...i, cat: c })));
