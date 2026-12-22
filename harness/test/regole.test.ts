import { describe, expect, it } from "vitest";
import { dimostratoPieno, validaTurno } from "../src/validatore";
import { deroghe } from "../src/deroghe";
import { calcolaDisposizioni } from "../src/passaggi";
import { svgTurno } from "../src/mappa";
import { SABATO, contesto, sala, usa } from "./aiuti";

const p = (id: string, coperti: number, unita: string) => ({ id, nome: id, coperti, unita });
const reg = (ctx: any, nome: string, coperti: number, unita: string, extra: object = {}) => usa(ctx, "registra", { nome, coperti, data: SABATO, turno: 1, unita, ...extra });

describe("unioni confermate", () => {
  it("13A+13B è un tavolo da 8 e 20+25 da 6", () => {
    expect(sala.unitaPerChiave("t13A+13B")!.posti).toBe(8);
    expect(sala.unitaPerChiave("t20+25")!.posti).toBe(6);
    expect(sala.etichetta("t20+25")).toBe("tavoli 20+25 uniti");
  });
  it("l'unione esclude i suoi tavoli", () => {
    expect(validaTurno(sala, [p("a", 8, "t13A+13B"), p("b", 4, "t13A")])[0]).toMatch(/13A/);
    expect(validaTurno(sala, [p("a", 6, "t20+25"), p("b", 4, "t20.q0-1")])).toHaveLength(1);
    expect(validaTurno(sala, [p("a", 6, "t20+25"), p("b", 4, "t21.q0-1")])).toEqual([]);
  });
  it("il conteggio del pieno tiene conto delle unioni", () => {
    // catalogo del 29/10: 14 posti da almeno 5, 6 da almeno 7
    expect(sala.maxUnita(5)).toBe(14);
    expect(sala.maxUnita(7)).toBe(6);
    expect(sala.maxUnita(1)).toBe(36);
    expect(dimostratoPieno(sala, new Array(6).fill(8))).toBe(false);
    expect(dimostratoPieno(sala, new Array(7).fill(8))).toBe(true);
  });
});

describe("tavoli grandi: decide il proprietario", () => {
  it("un gruppo piccolo sul tondo da 10 è una deroga, uno da 6 no", () => {
    expect(deroghe(sala, [], [p("a", 3, "t10")])[0]).toMatch(/tavolo 10.*almeno 6/);
    expect(deroghe(sala, [], [p("a", 6, "t10")])).toEqual([]);
    expect(deroghe(sala, [], [p("a", 8, "t11.g1")])).toEqual([]);
    expect(deroghe(sala, [p("a", 3, "t10")], [p("a", 3, "t10"), p("b", 2, "t3")])).toEqual([]); // già accettata prima
  });
  it("registra si ferma, e la conferma vale solo da un messaggio successivo", async () => {
    const ctx = contesto();
    expect((await reg(ctx, "Rossi", 3, "t10")).errore).toMatch(/chiedi al proprietario/i);
    expect((await reg(ctx, "Rossi", 3, "t10", { proprietario_conferma: true })).errore).toMatch(/chiedi al proprietario/i);
    ctx.messaggio = "m2";
    expect((await reg(ctx, "Rossi", 3, "t10")).errore).toMatch(/chiedi al proprietario/i);
    ctx.messaggio = "m3";
    expect((await reg(ctx, "Rossi", 3, "t10", { proprietario_conferma: true })).registrata).toBe(true);
  });
  it("la conferma vale per quella richiesta, non per un'altra", async () => {
    const ctx = contesto();
    await reg(ctx, "Rossi", 3, "t10");
    ctx.messaggio = "m2";
    expect((await reg(ctx, "Verdi", 2, "t10", { proprietario_conferma: true })).errore).toMatch(/chiedi/i);
  });
  it("cerca_posto propone il tavolo grande solo in fondo e dice che va chiesto", async () => {
    const ctx = contesto();
    const r = await usa(ctx, "cerca_posto", { data: SABATO, turno: 1, coperti: 3 });
    expect(r.opzioni[0].deroghe).toEqual([]);
    const occupati = sala.unita.filter((u) => !u.unione && u.tavolo !== "10" && u.tavolo !== "11" && (!u.quadrati || u.intero));
    for (const u of occupati) await reg(ctx, `C${u.chiave}`, u.posti, u.chiave);
    await reg(ctx, "Lungo", 20, "t11.g1");
    const f = await usa(ctx, "cerca_posto", { data: SABATO, turno: 1, coperti: 3 });
    expect(f.opzioni).toHaveLength(1);
    expect(f.opzioni[0]).toMatchObject({ unita: "t10" });
    expect(f.opzioni[0].deroghe).toHaveLength(1);
    expect(f.nota).toMatch(/chiedi al proprietario/i);
    ctx.messaggio = "m2"; // il proprietario ha risposto sì
    expect((await reg(ctx, "Tre", 3, "t10", { proprietario_conferma: true })).registrata).toBe(true);
  });
  it("fissa è un ordine del proprietario: esegue e avvisa", async () => {
    const ctx = contesto();
    const r = await reg(ctx, "Rossi", 3, "t14");
    const f = await usa(ctx, "fissa", { data: SABATO, prenotazione_id: r.id, unita: "t10" });
    expect(f.fissata).toBe(true);
    expect(f.avvisi[0]).toMatch(/tavolo 10/);
  });
});

describe("passaggio del cameriere", () => {
  const stanza = (lato: number) => ({
    turni: ["20:00"],
    scala: { lato_quadrato_cm: 80 },
    muri: [{ punti: [[0, 0], [lato, 0], [lato, lato], [0, lato], [0, 0]], spessore_cm: 0 }],
    tavoli: [{ id: "1", tipo: "blocco", x: lato / 2, y: lato / 2, moduli: 2, verso: "orizzontale", posti: 6, separabile: true }],
  });
  it("in una stanza larga il blocco si divide lasciando 80 cm", () => {
    const d = calcolaDisposizioni(stanza(200) as any, 80);
    const pezzi = d["1:1"]!;
    expect(pezzi).toHaveLength(2);
    // bordi interni: i centri dei due quadrati distano almeno 32 + 32 unità
    expect(Math.hypot(34 + pezzi[1].dx - pezzi[0].dx, pezzi[1].dy - pezzi[0].dy)).toBeGreaterThanOrEqual(64);
  });
  it("in una stanza stretta no", () => {
    expect(calcolaDisposizioni(stanza(70) as any, 80)["1:1"]).toBeNull();
  });
  it("dividere dove non ci sono 80 cm è una deroga, sala intera no", () => {
    const stretta = Object.create(sala, { disposizioni: { value: { "5:1": null } } });
    expect(deroghe(stretta, [], [p("a", 4, "t5.q0-0")])[0]).toMatch(/80 cm/);
    expect(deroghe(stretta, [], [p("a", 8, "t5.q0-2")])).toEqual([]);
  });
  it("sulla sala vera ogni combinazione di divisioni è stata calcolata", () => {
    expect(Object.keys(sala.disposizioni)).toHaveLength(31); // 4 (il 5) x 2 (il 7) x 4 (l'8) - tutto intero
    expect(sala.disposizioni["5:1"]).not.toBeNull();
  });
});

describe("lungo con due gruppi", () => {
  it("se il primo se ne va il secondo diventa il primo e il turno resta usabile", async () => {
    const ctx = contesto();
    const a = await reg(ctx, "A", 8, "t11.g1");
    await reg(ctx, "B", 8, "t11.g2");
    await usa(ctx, "annulla", { data: SABATO, prenotazione_id: a.id });
    expect((await reg(ctx, "C", 2, "t3")).registrata).toBe(true);
    expect((await ctx.store.serata(SABATO)).prenotazioni.find((x) => x.nome === "B")!.unita).toBe("t11.g1");
  });
  it("vale anche se il primo cambia turno o posto", async () => {
    for (const m of [{ nuovo_turno: 2, unita: "t11.g1", cliente_ha_accettato: true }, { unita: "t5.q0-2" }]) {
      const ctx = contesto();
      const a = await reg(ctx, "A", 8, "t11.g1");
      await reg(ctx, "B", 8, "t11.g2");
      expect((await usa(ctx, "modifica", { data: SABATO, prenotazione_id: a.id, ...m })).modificata).toBe(true);
      expect((await reg(ctx, "C", 2, "t3")).registrata).toBe(true);
    }
  });
});

describe("mappa della serata", () => {
  it("mostra chi siede dove, solo nel suo turno, con i nomi resi innocui", async () => {
    const ctx = contesto();
    await reg(ctx, "R<b>", 4, "t14");
    await reg(ctx, "Unito", 8, "t13A+13B");
    await reg(ctx, "Diviso", 4, "t5.q0-0");
    const s = await ctx.store.serata(SABATO);
    const primo = svgTurno(sala, s, 0);
    expect(primo).toMatch(/R&lt;b&gt; 4/);
    expect(primo).not.toMatch(/R<b>/);
    expect(primo.match(/Unito 8/g)).toHaveLength(1);
    expect(primo).toMatch(/Diviso 4/);
    expect(primo).toMatch(/3 prenotazioni, 16 coperti/);
    expect(svgTurno(sala, s, 1)).not.toMatch(/Unito/);
  });
});
