// Passaggio del cameriere: per ogni modo di dividere i blocchi, dove mettere i pezzi perché tra i tavoli resti il
// passaggio minimo (bordo contro bordo). Si calcola una volta sola, quando si genera la sala, non a ogni messaggio.
import { cmPerUnita, dentro, distanza, distanzaMuro, formaPezzo, formaTavolo, num, rettangolo, sposta, type Poligono, type Punto } from "./geometria";
import type { DatiSala, Tavolo } from "./sala";

export interface PezzoSpostato {
  tavolo: string;
  a: number;
  b: number;
  dx: number; // unità del disegno
  dy: number;
}
/** Chiave "5:1,2|7:1" (tagli per blocco) -> posizioni dei pezzi, o null se il passaggio non c'è. */
export type Disposizioni = Record<string, PezzoSpostato[] | null>;

const PASSO = 4; // 10 cm
const RAGGIO = 60; // 150 cm: quanto si sposta al massimo un pezzo
const MAX_NODI = 200_000; // oltre: "non trovato", quindi si chiede al proprietario

export function chiaveTagli(tagli: Map<string, number[]>, ordine: string[]): string {
  return ordine.filter((id) => tagli.get(id)?.length).map((id) => `${id}:${[...tagli.get(id)!].sort((x, y) => x - y).join(",")}`).join("|");
}

const pezziDaTagli = (k: number, tagli: number[]): [number, number][] => {
  const inizi = [0, ...tagli];
  return inizi.map((a, i) => [a, (inizi[i + 1] ?? k) - 1]);
};

interface Pezzo {
  tavolo: string;
  a: number;
  b: number;
  forma: Poligono;
  posti: Punto[];
}

export function calcolaDisposizioni(dati: DatiSala, passaggioCm: number): Disposizioni {
  const u = cmPerUnita(dati);
  const min = passaggioCm / u;
  const blocchi = dati.tavoli.filter((t) => t.tipo === "blocco" && t.separabile);
  const forme = new Map(dati.tavoli.map((t) => [String(t.id), formaTavolo(t)]));
  const muri = ((dati.muri as { punti: Punto[]; spessore_cm?: number }[]) ?? []).filter((m) => m?.punti?.length > 1);
  const contorno = muri[0]?.punti;
  type R = { x: number; y: number; w: number; h: number; rot?: number; spazio_libero_cm?: number };
  const zona = (o: R, margine = 0) => rettangolo(num(o.x) + num(o.w) / 2, num(o.y) + num(o.h) / 2, num(o.w) + 2 * margine, num(o.h) + 2 * margine, num(o.rot));
  const vietate = [
    ...((dati.ostacoli as R[]) ?? []).map((o) => zona(o)),
    ...[...((dati.passaggi as R[]) ?? []), ...((dati.porte as R[]) ?? []), ...(dati.ingresso ? [dati.ingresso as R] : [])].map((o) => zona(o, num(o.spazio_libero_cm) / u)),
  ];

  const spostamenti: Punto[] = [];
  for (let x = -RAGGIO; x <= RAGGIO; x += PASSO) for (let y = -RAGGIO; y <= RAGGIO; y += PASSO) spostamenti.push([x, y]);
  spostamenti.sort((p, q) => Math.hypot(...p) - Math.hypot(...q));

  // fermo al suo posto un pezzo va sempre bene; spostato, non può stare più stretto di com'è nel disegno
  const libero = (f: Poligono, [dx, dy]: Punto, altri: { forma: Poligono; serve: number }[]): boolean => {
    if (dx === 0 && dy === 0) return true;
    const p = sposta(f, dx, dy);
    if (contorno && !p.every((q) => dentro(q, contorno))) return false;
    if (muri.some((m) => distanzaMuro(p, m.punti) < num(m.spessore_cm) / u / 2)) return false;
    if (vietate.some((z) => distanza(p, z) < 0.1)) return false;
    return altri.every((o) => distanza(p, o.forma) >= o.serve - 1e-6);
  };

  function prova(tagli: Map<string, number[]>): PezzoSpostato[] | null {
    const pezzi: Pezzo[] = [];
    for (const t of blocchi) {
      const c = tagli.get(String(t.id));
      if (!c?.length) continue;
      for (const [a, b] of pezziDaTagli(Number(t.moduli), c)) {
        const forma = formaPezzo(t as Tavolo, a, b);
        const altri = [...forme].filter(([id]) => !tagli.get(id)?.length).map(([, f]) => ({ forma: f, serve: Math.min(min, distanza(forma, f)) }));
        pezzi.push({ tavolo: String(t.id), a, b, forma, posti: spostamenti.filter((s) => libero(forma, s, altri)) });
      }
    }
    const serve = pezzi.map((p) => pezzi.map((q) => (p.tavolo === q.tavolo ? min : Math.min(min, distanza(p.forma, q.forma)))));
    // la distanza tra due pezzi dipende solo da quanto si sposta uno rispetto all'altro: una tabella per coppia
    const N = (4 * RAGGIO) / PASSO + 1;
    const tabella = pezzi.map((p, i) => pezzi.map((q, j) => {
      if (j >= i) return undefined;
      const t = new Int8Array(N * N).fill(-1);
      return ([x1, y1]: Punto, [x2, y2]: Punto): boolean => {
        const dx = x1 - x2;
        const dy = y1 - y2;
        const k = ((dx + 2 * RAGGIO) / PASSO) * N + (dy + 2 * RAGGIO) / PASSO;
        if (t[k] < 0) t[k] = Number(distanza(sposta(p.forma, dx, dy), q.forma) >= serve[i][j] - 1e-6);
        return t[k] === 1;
      };
    }));
    const vanno = (i: number, s: Punto, j: number, q: Punto) => (i > j ? tabella[i][j]!(s, q) : tabella[j][i]!(q, s));
    const scelti: Punto[] = [];
    let nodi = 0;
    // si sistema per primo il pezzo con meno posti rimasti; ogni scelta toglie agli altri i posti troppo vicini
    const cerca = (resto: Map<number, Punto[]>): boolean => {
      if (!resto.size) return true;
      const [i, posti] = [...resto].reduce((a, b) => (b[1].length < a[1].length ? b : a));
      for (const s of posti) {
        if (++nodi > MAX_NODI) return false;
        const dopo = new Map<number, Punto[]>();
        for (const [j, q] of resto) if (j !== i) dopo.set(j, q.filter((x) => vanno(i, s, j, x)));
        if ([...dopo.values()].some((q) => !q.length)) continue;
        scelti[i] = s;
        if (cerca(dopo)) return true;
      }
      return false;
    };
    const trovato = cerca(new Map(pezzi.map((p, i) => [i, p.posti])));
    if (!trovato && nodi > MAX_NODI) console.warn(`passaggi: ricerca interrotta per ${chiaveTagli(tagli, [...tagli.keys()])}`);
    return trovato ? pezzi.map((p, i) => ({ tavolo: p.tavolo, a: p.a, b: p.b, dx: scelti[i][0], dy: scelti[i][1] })) : null;
  }

  const ordine = blocchi.map((t) => String(t.id));
  let combinazioni: Map<string, number[]>[] = [new Map()];
  for (const t of blocchi) {
    const k = Number(t.moduli);
    const modi = Array.from({ length: 2 ** (k - 1) }, (_, m) => Array.from({ length: k - 1 }, (_, i) => i + 1).filter((i) => m & (1 << (i - 1))));
    combinazioni = combinazioni.flatMap((c) => modi.map((m) => new Map(c).set(String(t.id), m)));
  }
  const esito: Disposizioni = {};
  for (const c of combinazioni) {
    const k = chiaveTagli(c, ordine);
    if (k) esito[k] = prova(c);
  }
  return esito;
}
