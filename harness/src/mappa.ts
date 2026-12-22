// La sala di una serata, un disegno SVG per turno: chi siede a ogni tavolo. Stessi colori di ristorante/mappa_piantina.py.
import { chiaveDivisioni } from "./deroghe";
import { centro, cmPerUnita, formaPezzo, formaTavolo, num, rettangolo, sposta, type Poligono, type Punto } from "./geometria";
import type { Sala, Tavolo } from "./sala";
import { attive, dataBreve, nomeTurno } from "./strumenti";
import type { Prenotazione, Serata } from "./tipi";

const PIENO = "#ffd98a";
const STILE: Record<string, [string, string]> = {
  quadrato: ["#eceae4", "#888780"], blocco: ["#d6efe6", "#1d9e75"], lungo: ["#dbe9f8", "#378add"],
  rettangolare: ["#fae1d8", "#d85a30"], panca: ["#f8e7c7", "#ba7517"], tondo: ["#e7e4fb", "#7f77dd"],
};
type R = { nome?: string; x: number; y: number; w: number; h: number; rot?: number };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const breve = (s: string, n: number) => ([...s].length <= n ? s : `${[...s].slice(0, n - 1).join("")}…`);
const testo = (x: number, y: number, t: string, corpo: number, stile = "") =>
  `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${corpo}" text-anchor="middle" ${stile}>${esc(t)}</text>`;
const ALONE = `fill="#111" paint-order="stroke" stroke="#fff" stroke-width="2.2" font-weight="700"`;
const poligono = (p: Poligono, fill: string, stroke: string, altro = "") =>
  `<polygon points="${p.map((q) => q.map((v) => v.toFixed(1)).join(",")).join(" ")}" fill="${fill}" stroke="${stroke}" stroke-width="1.1" ${altro}/>`;
const zona = (o: R) => rettangolo(num(o.x) + num(o.w) / 2, num(o.y) + num(o.h) / 2, num(o.w), num(o.h), num(o.rot));

export function didascalia(sala: Sala, s: Serata, turno: number): string {
  const l = attive(s, turno);
  return `${dataBreve(s.data)} · ${nomeTurno(sala, turno)} · ${l.length} prenotazioni, ${l.reduce((n, p) => n + p.coperti, 0)} coperti`;
}

export function svgTurno(sala: Sala, s: Serata, turno: number): string {
  const d = sala.dati;
  const lista = attive(s, turno);
  const b = (d.sala as R | undefined) ?? { x: 40, y: 40, w: 580, h: 780 };
  const v = { x: b.x - 10, y: b.y - 34, w: b.w + 20, h: b.h + 60 };
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${v.x} ${v.y} ${v.w} ${v.h}" font-family="Helvetica, Arial, sans-serif">`,
    `<rect x="${v.x}" y="${v.y}" width="${v.w}" height="${v.h}" fill="#fff"/>`,
    testo(v.x + v.w / 2, v.y + 20, didascalia(sala, s, turno), 14, `font-weight="700" fill="#2c2c2a"`),
  ];
  for (const p of (d.passaggi as R[]) ?? []) out.push(poligono(zona(p), "#eef5fc", "#85b7eb"));
  for (const o of (d.ostacoli as R[]) ?? []) {
    out.push(poligono(zona(o), "#e4e1d8", "#8a8778"));
    const nome = String(o.nome ?? "");
    if (nome.length * 5 < o.w && o.h > 12) out.push(testo(o.x + o.w / 2, o.y + o.h / 2 + 3, nome, 9, `fill="#5f5e5a"`));
  }
  for (const m of (d.muri as { punti: Punto[]; spessore_cm?: number }[]) ?? []) {
    out.push(`<polyline points="${m.punti.map((p) => p.join(",")).join(" ")}" fill="none" stroke="#2c2c2a" stroke-width="${(num(m.spessore_cm, 10) / cmPerUnita(d)).toFixed(1)}"/>`);
  }
  for (const p of (d.porte as R[]) ?? []) out.push(poligono(zona(p), "#fff", "#ba7517"));
  if (d.ingresso) {
    const e = d.ingresso as R;
    out.push(poligono(zona(e), "#ef9f27", "#ba7517"), testo(e.x + e.w / 2 - 30, e.y - 10, "ingresso", 9, `fill="#5f5e5a"`));
  }

  const chi = (unita: string) => lista.find((p) => p.unita === unita);
  const unioneDi = (id: string) => lista.find((p) => sala.unitaPerChiave(p.unita)?.unione?.includes(id));
  const nome = (p: Prenotazione, n = 9) => `${breve(p.nome, n)} ${p.coperti}`;
  const scritte: string[] = []; // sopra a tutto
  const numero = ([x, y]: Punto, id: string) => scritte.push(testo(x, y - 3, id, 9, `fill="#0f4e8a" paint-order="stroke" stroke="#fff" stroke-width="2.2" font-weight="700"`));
  const divisi = sala.disposizioni[chiaveDivisioni(sala, lista)] ?? [];

  const semplice = (t: Tavolo, forma: Poligono) => {
    const id = String(t.id);
    const [fill, stroke] = STILE[t.tipo] ?? ["#eee", "#888"];
    const c = centro(forma);
    if (t.tipo === "lungo") {
      const g1 = chi(`t${id}.g1`);
      const g2 = chi(`t${id}.g2`);
      out.push(poligono(forma, g1 ? PIENO : fill, stroke));
      numero(c, id);
      const w = num(t.w);
      if (g2) out.push(`<line x1="${c[0]}" y1="${c[1] - num(t.h) / 2}" x2="${c[0]}" y2="${c[1] + num(t.h) / 2}" stroke="${stroke}" stroke-dasharray="3 2"/>`);
      if (g1) scritte.push(testo(g2 ? c[0] - w / 4 : c[0], c[1] + 9, nome(g1, 14), 9, ALONE));
      if (g2) scritte.push(testo(c[0] + w / 4, c[1] + 9, nome(g2, 14), 9, ALONE));
      return;
    }
    const u = unioneDi(id);
    const p = u ?? chi(t.tipo === "blocco" ? `t${id}.q0-${Number(t.moduli) - 1}` : `t${id}`);
    out.push(poligono(forma, p ? PIENO : fill, stroke));
    numero(c, id);
    if (p && !u) scritte.push(testo(c[0], c[1] + 8, nome(p), 8, ALONE));
  };

  for (const t of sala.tavoli) {
    const id = String(t.id);
    const occupati = lista.map((p) => ({ p, u: sala.unitaPerChiave(p.unita)! })).filter(({ u }) => u.tavolo === id && u.quadrati && !u.intero);
    if (!occupati.length) {
      semplice(t, formaTavolo(t));
      continue;
    }
    const messi = divisi.filter((x) => x.tavolo === id);
    // senza una disposizione calcolata (il proprietario ha accettato di stare stretto) i pezzi restano dove sono
    const pezzi = messi.length ? messi : occupati.map(({ u }) => ({ a: u.quadrati![0], b: u.quadrati![1], dx: 0, dy: 0 }));
    if (!messi.length) out.push(poligono(formaTavolo(t), STILE.blocco[0], STILE.blocco[1]));
    for (const q of pezzi) {
      const f = sposta(formaPezzo(t, q.a, q.b), q.dx, q.dy);
      const p = occupati.find(({ u }) => u.quadrati![0] === q.a && u.quadrati![1] === q.b)?.p;
      out.push(poligono(f, p ? PIENO : STILE.blocco[0], "#c0560b", `stroke-dasharray="4 2"`));
      const c = centro(f);
      numero(c, q.a === q.b ? `${id}/${q.a + 1}` : `${id}/${q.a + 1}-${q.b + 1}`);
      if (p) scritte.push(testo(c[0], c[1] + 8, nome(p), 8, ALONE));
    }
  }
  for (const p of lista) {
    const u = sala.unitaPerChiave(p.unita);
    if (!u?.unione) continue;
    const centri = u.unione.map((id) => centro(formaTavolo(sala.tavolo(id)!)));
    out.push(`<polyline points="${centri.map((c) => c.join(",")).join(" ")}" stroke="#c0560b" stroke-width="5" fill="none"/>`);
    const [x, y] = centro(centri);
    scritte.push(testo(x, y + 14, nome(p, 14), 9, ALONE));
  }
  out.push(...scritte, testo(v.x + v.w / 2, v.y + v.h - 6, "Giallo = occupato · tratteggio = blocco diviso, con i pezzi spostati per far passare il cameriere", 9, `fill="#5f5e5a"`), "</svg>");
  return out.join("\n");
}

export function paginaSerata(sala: Sala, s: Serata): string {
  const viste = sala.turni.map((_, i) => svgTurno(sala, s, i)).join("\n<hr>\n");
  return `<!DOCTYPE html><html lang="it"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(dataBreve(s.data))}</title></head><body style="margin:0;background:#fff">\n${viste}\n</body></html>`;
}
