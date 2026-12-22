// Regole che solo il proprietario può rompere: tavoli grandi ai gruppi piccoli e passaggio del cameriere.
import { chiaveTagli } from "./passaggi";
import type { Sala } from "./sala";
import type { Posto } from "./validatore";

/** I tagli dei blocchi separabili in un piano: dove finisce un pezzo occupato e comincia il resto. */
export function chiaveDivisioni(sala: Sala, posti: Posto[]): string {
  const tagli = new Map<string, Set<number>>();
  for (const p of posti) {
    const u = sala.unitaPerChiave(p.unita);
    if (!u?.quadrati || u.intero) continue;
    const [a, b] = u.quadrati;
    const s = tagli.get(u.tavolo) ?? new Set<number>();
    if (a > 0) s.add(a);
    if (b + 1 < Number(sala.tavolo(u.tavolo)!.moduli)) s.add(b + 1);
    tagli.set(u.tavolo, s);
  }
  return chiaveTagli(new Map([...tagli].map(([k, v]) => [k, [...v]])), sala.tavoli.map((t) => String(t.id)));
}

/** Le regole rotte dal piano nuovo che non lo erano già nel piano di prima. */
export function deroghe(sala: Sala, prima: Posto[], dopo: Posto[]): string[] {
  const righe: string[] = [];
  for (const p of dopo) {
    const u = sala.unitaPerChiave(p.unita);
    const min = u && sala.minimoPersone[u.tavolo];
    if (!u || !min || p.coperti >= min) continue;
    if (prima.some((x) => x.id === p.id && x.unita === p.unita && x.coperti === p.coperti)) continue;
    // il secondo gruppo del lungo che diventa il primo non è una scelta nuova
    if (prima.some((x) => x.id === p.id && x.coperti === p.coperti && sala.unitaPerChiave(x.unita)?.tavolo === u.tavolo)) continue;
    righe.push(`${p.nome} in ${p.coperti} al tavolo ${u.tavolo}, che si tiene per gruppi da almeno ${min}`);
  }
  const k = chiaveDivisioni(sala, dopo);
  if (k && !sala.disposizioni[k] && k !== chiaveDivisioni(sala, prima)) {
    righe.push(`dividendo così i tavoli (${k.split("|").map((x) => x.split(":")[0]).join(", ")}) non restano ${sala.passaggioCm} cm di passaggio per il cameriere`);
  }
  return righe;
}
