/**
 * Fondos de la interfaz como degradados CSS puros.
 *
 * Frente a una imagen (SVG/JPG): no hay petición de red, no hay decodificación
 * ni re-rasterizado al redimensionar la ventana, y se pintan con la propia capa
 * del elemento en la GPU. Son estáticos: nunca se animan.
 */
export const HEADER_BG =
  "radial-gradient(circle at 88% 0%, rgba(169,173,228,0.45) 0%, rgba(169,173,228,0) 55%), " +
  "radial-gradient(circle at 0% 100%, rgba(124,131,230,0.40) 0%, rgba(124,131,230,0) 50%), " +
  "linear-gradient(135deg, #2d2f66 0%, #454898 55%, #6469c8 100%)";
