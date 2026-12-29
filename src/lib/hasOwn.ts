// Propiedad propia de un objeto (no heredada). Las tablas de equivalencias la usan para que
// "constructor" o "__proto__" no devuelvan funciones del prototipo. Object.hasOwn no está en el lib del proyecto.
export function hasOwn(obj: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}
