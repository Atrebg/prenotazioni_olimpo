// Forme dei tavoli in unità del disegno (un quadrato = 32 unità). Usata per i passaggi e per la mappa.
import type { DatiSala, Tavolo } from "./sala";

export type Punto = [number, number];
export type Poligono = Punto[];
export const LATO = 32;
export const GAP = 2;

export const num = (v: unknown, d = 0): number => (Number.isFinite(Number(v)) && v !== null && v !== undefined ? Number(v) : d);
export const cmPerUnita = (dati: DatiSala): number => num((dati.scala as { lato_quadrato_cm?: number } | undefined)?.lato_quadrato_cm, 80) / LATO;

/** Rettangolo w x h col centro spostato di (ox, oy) rispetto al perno (cx, cy), ruotato attorno al perno. */
export function rettangolo(cx: number, cy: number, w: number, h: number, rot = 0, ox = 0, oy = 0): Poligono {
  const a = (rot * Math.PI) / 180;
  return ([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]] as Punto[]).map(([x, y]) => [
    cx + (ox + x) * Math.cos(a) - (oy + y) * Math.sin(a),
    cy + (ox + x) * Math.sin(a) + (oy + y) * Math.cos(a),
  ]);
}

/** Il pezzo di un blocco dal quadrato a al quadrato b (compresi). */
export function formaPezzo(t: Tavolo, a: number, b: number): Poligono {
  const k = Number(t.moduli);
  const lungo = (b - a + 1) * (LATO + GAP) - GAP;
  const c = -(k * (LATO + GAP) - GAP) / 2 + a * (LATO + GAP) + lungo / 2;
  return t.verso === "orizzontale"
    ? rettangolo(num(t.x), num(t.y), lungo, LATO, num(t.rot), c, 0)
    : rettangolo(num(t.x), num(t.y), LATO, lungo, num(t.rot), 0, c);
}

export function formaTavolo(t: Tavolo): Poligono {
  if (t.tipo === "tondo") {
    return Array.from({ length: 24 }, (_, i) => [num(t.x) + num(t.r) * Math.cos((i * Math.PI) / 12), num(t.y) + num(t.r) * Math.sin((i * Math.PI) / 12)]);
  }
  if (t.tipo === "blocco") return formaPezzo(t, 0, Number(t.moduli) - 1);
  return rettangolo(num(t.x), num(t.y), num(t.w, LATO), num(t.h, LATO), num(t.rot));
}

export const sposta = (p: Poligono, dx: number, dy: number): Poligono => p.map(([x, y]) => [x + dx, y + dy]);
export const centro = (p: Poligono): Punto => [p.reduce((n, q) => n + q[0], 0) / p.length, p.reduce((n, q) => n + q[1], 0) / p.length];

export function dentro([px, py]: Punto, pol: Poligono): boolean {
  let r = false;
  for (let i = 0, j = pol.length - 1; i < pol.length; j = i++) {
    const [x1, y1] = pol[i];
    const [x2, y2] = pol[j];
    if (y1 > py !== y2 > py && px < ((x2 - x1) * (py - y1)) / (y2 - y1) + x1) r = !r;
  }
  return r;
}

function puntoSegmento([px, py]: Punto, a: Punto, b: Punto): number {
  const vx = b[0] - a[0];
  const vy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((px - a[0]) * vx + (py - a[1]) * vy) / (vx * vx + vy * vy || 1)));
  return Math.hypot(px - a[0] - t * vx, py - a[1] - t * vy);
}

function siIncrociano(a: Punto, b: Punto, c: Punto, d: Punto): boolean {
  const v = (p: Punto, q: Punto, r: Punto) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return v(a, b, c) * v(a, b, d) < 0 && v(c, d, a) * v(c, d, b) < 0;
}

/** Distanza tra due spezzate (chiuse se `chiusa`), 0 se si incrociano. */
function distanzaLinee(A: Poligono, B: Poligono, chiusaB: boolean): number {
  let m = Infinity;
  const nB = chiusaB ? B.length : B.length - 1;
  for (let i = 0; i < A.length; i++) {
    const a1 = A[i];
    const a2 = A[(i + 1) % A.length];
    for (let j = 0; j < nB; j++) {
      const b1 = B[j];
      const b2 = B[(j + 1) % B.length];
      if (siIncrociano(a1, a2, b1, b2)) return 0;
      m = Math.min(m, puntoSegmento(a1, b1, b2), puntoSegmento(b1, a1, a2), puntoSegmento(b2, a1, a2));
    }
  }
  return m;
}

export function distanza(A: Poligono, B: Poligono): number {
  if (dentro(A[0], B) || dentro(B[0], A)) return 0;
  return distanzaLinee(A, B, true);
}

export const distanzaMuro = (A: Poligono, muro: Poligono): number => distanzaLinee(A, muro, false);
