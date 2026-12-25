/**
 * Acceso al DOM por id. El HTML es el contrato de la app: si un elemento falta,
 * fallar en el arranque con un mensaje claro es mejor que un `null` silencioso.
 */
export function byId<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error('missing #' + id);
  return element as T;
}
