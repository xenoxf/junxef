/** Shared transport constants. Kept apart so services never import each other just for a string. */

export const API_PREFIX = "/api/v1";

export const CONNECTION_ERROR_MESSAGE =
  "No se pudo conectar con el servidor. Comprueba que el backend esté en marcha.";

export const STREAM_ERROR_MESSAGE =
  "Se perdió la conexión con la lección. Inténtalo de nuevo.";
