// Sedes de D'Neyla. Cada una tiene su propia caja, inventario y ventas.
export const SEDES = [
  {id: 'manga', nombre: 'Manga'},
  {id: 'centro', nombre: 'Centro Histórico'},
] as const;

export type SedeId = (typeof SEDES)[number]['id'];
export type Sede = {id: SedeId; nombre: string};

export function isSede(value: unknown): value is SedeId {
  return SEDES.some(s => s.id === value);
}

export function sedeNombre(id: string) {
  return SEDES.find(s => s.id === id)?.nombre ?? id;
}
