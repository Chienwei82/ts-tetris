/**
 * Fondo `inert` mientras hay un diálogo modal abierto.
 *
 * La trampa de foco (`focusTrap.ts`) impide que Tab se escape, pero no oculta
 * el resto de la página a los lectores de pantalla ni a la navegación
 * secuencial. Aquí se mantiene una pila de diálogos: todo el contenido de
 * `body` que no sea (ni contenga) un diálogo abierto queda `inert`.
 *
 * Uso: `const release = lockBackground(dialog)` al abrir el diálogo y `release()`
 * al cerrarlo. La pila permite diálogos anidados sin pisarse.
 */
const openDialogs: HTMLElement[] = [];

function syncBackgroundInert(): void {
  const anyOpen = openDialogs.length > 0;
  for (const child of Array.from(document.body.children)) {
    if (!(child instanceof HTMLElement)) continue;
    const isDialog = openDialogs.some((d) => child === d || child.contains(d) || d.contains(child));
    child.inert = anyOpen && !isDialog;
  }
}

/** Bloquea el fondo mientras `dialog` esté abierto. Devuelve la función para liberarlo. */
export function lockBackground(dialog: HTMLElement): () => void {
  openDialogs.push(dialog);
  syncBackgroundInert();
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const index = openDialogs.indexOf(dialog);
    if (index >= 0) openDialogs.splice(index, 1);
    syncBackgroundInert();
  };
}
