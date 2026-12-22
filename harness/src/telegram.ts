// Telegram: legge gli aggiornamenti (webhook o long polling), risponde, scarta i duplicati e chi non è autorizzato.
import { rispondi, type Dipendenze } from "./agente";
import { didascalia, paginaSerata, svgTurno } from "./mappa";
import { aggiungiGiorni, controllaData, dataLocale } from "./orari";
import { dataBreve, testoRiepilogo } from "./strumenti";

export interface ConfigTelegram {
  token: string;
  /** Id delle chat autorizzate (il proprietario). Chiunque altro viene ignorato. */
  ammessi: string[];
  fetchImpl?: typeof fetch;
  /** Da SVG a PNG. Se manca, la piantina si manda come pagina HTML. */
  disegna?: (svg: string) => Promise<Uint8Array>;
}

export interface Update {
  update_id: number;
  message?: { message_id: number; chat: { id: number }; text?: string; from?: { id: number } };
  callback_query?: { id: string; data?: string; message?: { chat: { id: number } }; from?: { id: number } };
}

const MAX_TESTO = 4000; // il limite di Telegram è 4096

export function elencoChat(s: string | undefined): string[] {
  return (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);
}

async function api(cfg: ConfigTelegram, metodo: string, corpo: object | FormData): Promise<any> {
  const r = await (cfg.fetchImpl ?? fetch)(`https://api.telegram.org/bot${cfg.token}/${metodo}`, {
    method: "POST",
    ...(corpo instanceof FormData ? { body: corpo } : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) }),
  });
  const j = (await r.json().catch(() => ({}))) as { ok?: boolean; description?: string; result?: unknown };
  if (!r.ok || j.ok === false) throw new Error(`Telegram ${metodo}: ${j.description ?? r.status}`);
  return j.result;
}

export function spezza(testo: string, max = MAX_TESTO): string[] {
  if (testo.length <= max) return [testo];
  const parti: string[] = [];
  let resto = testo;
  while (resto.length > max) {
    let taglio = resto.lastIndexOf("\n", max);
    if (taglio < max / 2) taglio = max;
    parti.push(resto.slice(0, taglio));
    resto = resto.slice(taglio).replace(/^\n/, "");
  }
  if (resto) parti.push(resto);
  return parti;
}

/** callback_data di Telegram: al massimo 64 byte. */
export function dataPulsante(testo: string): string {
  const enc = new TextEncoder();
  let t = testo;
  while (enc.encode(t).length > 64) t = t.slice(0, -1);
  return t;
}

export interface Pulsante {
  text: string;
  callback_data: string;
}

/** Due pulsanti per riga: di più, sul telefono si tagliano. */
const righe = (p: Pulsante[]): Pulsante[][] => p.flatMap((_, i) => (i % 2 ? [] : [p.slice(i, i + 2)]));

const pulsantiSerata = (data: string): Pulsante[] => [
  { text: `Piantina ${dataBreve(data)}`, callback_data: `piantina:${data}` },
  { text: `Riepilogo ${dataBreve(data)}`, callback_data: `riepilogo:${data}` },
];

export async function inviaMessaggio(cfg: ConfigTelegram, chat: string, testo: string, opzioni?: (string | Pulsante)[]): Promise<void> {
  const parti = spezza(testo);
  for (let i = 0; i < parti.length; i++) {
    const ultima = i === parti.length - 1;
    await api(cfg, "sendMessage", {
      chat_id: chat,
      text: parti[i],
      ...(ultima && opzioni?.length ? { reply_markup: { inline_keyboard: righe(opzioni.map((o) => (typeof o === "string" ? { text: o, callback_data: dataPulsante(o) } : o))) } } : {}),
    });
  }
}

/** La sala di una serata, un'immagine per turno. */
export async function inviaPiantina(dip: Dipendenze, cfg: ConfigTelegram, chat: string, data: string, turni = dip.sala.turni.map((_, i) => i)): Promise<void> {
  const s = await dip.store.serata(data);
  const manda = async (metodo: string, campo: string, file: Blob, nome: string, didasc: string) => {
    const f = new FormData();
    f.set("chat_id", chat);
    f.set("caption", didasc);
    f.set(campo, file, nome);
    await api(cfg, metodo, f);
  };
  if (!cfg.disegna) {
    await manda("sendDocument", "document", new Blob([paginaSerata(dip.sala, s)], { type: "text/html" }), `sala-${data}.html`, `Sala ${dataBreve(data)}`);
    return;
  }
  for (const t of turni) {
    const png = await cfg.disegna(svgTurno(dip.sala, s, t));
    await manda("sendPhoto", "photo", new Blob([png as Uint8Array<ArrayBuffer>], { type: "image/png" }), `sala-${data}-${t + 1}.png`, didascalia(dip.sala, s, t));
  }
}

const AIUTO =
  "Scrivimi le prenotazioni come le diresti a voce: \"Rossi 4 sabato alle 20:30\". Posso anche modificarle, annullarle o spostarle di tavolo.\n/piantina: chi siede dove\n/riepilogo: l'elenco della serata";

/** Comandi e pulsanti a cui si risponde senza modello, quindi senza costi. false = non è uno di questi. */
async function comando(dip: Dipendenze, cfg: ConfigTelegram, chat: string, testo: string): Promise<boolean> {
  if (/^\/(start|help|aiuto)\b/i.test(testo)) {
    await inviaMessaggio(cfg, chat, AIUTO);
    return true;
  }
  const m = /^\/?(piantina|riepilogo)(?:@\w+)?(?:[:\s]+(\d{4}-\d{2}-\d{2}))?$/i.exec(testo);
  if (!m) return false;
  const cosa = m[1].toLowerCase();
  const oggi = dataLocale((dip.adesso ?? (() => new Date()))());
  if (!m[2]) {
    const giorni = Array.from({ length: 8 }, (_, i) => aggiungiGiorni(oggi, i));
    await inviaMessaggio(cfg, chat, "Di quale giorno?", giorni.map((d, i) => ({ text: `${i ? "" : "oggi "}${dataBreve(d)}`, callback_data: `${cosa}:${d}` })));
    return true;
  }
  const errore = controllaData(m[2], oggi);
  if (errore) await inviaMessaggio(cfg, chat, errore);
  else if (cosa === "riepilogo") await inviaMessaggio(cfg, chat, testoRiepilogo(dip.sala, await dip.store.serata(m[2])), pulsantiSerata(m[2]).slice(0, 1));
  else await inviaPiantina(dip, cfg, chat, m[2]);
  return true;
}

export async function impostaComandi(cfg: ConfigTelegram): Promise<void> {
  await api(cfg, "setMyCommands", {
    commands: [
      { command: "piantina", description: "Chi siede dove, un'immagine per turno" },
      { command: "riepilogo", description: "L'elenco delle prenotazioni di una serata" },
    ],
  });
}

export interface EsitoUpdate {
  stato: "risposto" | "duplicato" | "ignorato" | "errore";
  motivo?: string;
}

/**
 * Prende in carico un aggiornamento. Un update già visto si scarta (Telegram può rimandarlo); l'id si segna PRIMA di
 * elaborare, così un nuovo invio non registra due volte la stessa prenotazione.
 */
export async function gestisciUpdate(dip: Dipendenze, cfg: ConfigTelegram, u: Update): Promise<EsitoUpdate> {
  const cb = u.callback_query;
  const chat = String(cb?.message?.chat.id ?? u.message?.chat.id ?? "");
  const testo = (cb?.data ?? u.message?.text ?? "").trim();
  if (!chat || !testo) return { stato: "ignorato", motivo: "niente testo" };
  if (!cfg.ammessi.includes(chat)) return { stato: "ignorato", motivo: `chat non autorizzata (${chat})` };
  if (u.update_id <= (await dip.store.ultimoUpdate())) return { stato: "duplicato" };
  await dip.store.salvaUltimoUpdate(u.update_id);
  try {
    if (cb) await api(cfg, "answerCallbackQuery", { callback_query_id: cb.id }).catch(() => undefined);
    await api(cfg, "sendChatAction", { chat_id: chat, action: "typing" }).catch(() => undefined);
    if (await comando(dip, cfg, chat, testo)) return { stato: "risposto" };
    const r = await rispondi(dip, chat, testo);
    await inviaMessaggio(cfg, chat, r.testo, r.opzioni ?? r.cambiate?.flatMap((c) => pulsantiSerata(c.data)));
    // la risposta è già arrivata: un'immagine che non parte non deve sembrare una prenotazione persa
    try {
      for (const c of r.cambiate ?? []) if (c.turni.length && !r.piantine?.includes(c.data)) await inviaPiantina(dip, cfg, chat, c.data, c.turni);
      for (const d of r.piantine ?? []) await inviaPiantina(dip, cfg, chat, d);
    } catch (e) {
      await inviaMessaggio(cfg, chat, "Non sono riuscito a mandare la piantina, ma le prenotazioni sono salvate. Riprova con /piantina.");
      return { stato: "risposto", motivo: `piantina: ${e instanceof Error ? e.message : String(e)}` };
    }
    return { stato: "risposto" };
  } catch (e) {
    const motivo = e instanceof Error ? e.message : String(e);
    await inviaMessaggio(cfg, chat, "Non sono riuscito a rispondere (errore tecnico). Prima di ripetere una prenotazione controlla il /riepilogo.").catch(() => undefined);
    return { stato: "errore", motivo };
  }
}

/** Long polling (prove in locale, senza indirizzo pubblico). */
export async function leggiAggiornamenti(cfg: ConfigTelegram, offset: number, attesaS = 25): Promise<Update[]> {
  return (await api(cfg, "getUpdates", { offset, timeout: attesaS, allowed_updates: ["message", "callback_query"] })) as Update[];
}
