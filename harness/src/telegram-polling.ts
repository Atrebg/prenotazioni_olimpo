// Bot Telegram in long polling per le prove in locale:
//   npm run telegram      (TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_IDS e OPENROUTER_API_KEY nell'ambiente o nel file .env)
// Senza TELEGRAM_CHAT_IDS non risponde a nessuno, ma scrive qui l'id di chi gli scrive: serve a trovare il proprio.
// Prima di usarlo, se c'è un webhook impostato, toglilo (node scripts/webhook.mjs togli).
import { existsSync } from "node:fs";
import { disegnaPng } from "./immagine";
import { clientOpenRouter, MODELLO_DEFAULT, SFORZO_DEFAULT } from "./openrouter";
import { Sala, type DatiSala } from "./sala";
import { FileStore } from "./store-file";
import { elencoChat, gestisciUpdate, impostaComandi, leggiAggiornamenti } from "./telegram";
import datiSala from "./generato/sala.json";

if (existsSync(".env")) process.loadEnvFile(".env"); // l'ambiente vince sul file
const token = process.env.TELEGRAM_BOT_TOKEN;
const chiave = process.env.OPENROUTER_API_KEY;
const ammessi = elencoChat(process.env.TELEGRAM_CHAT_IDS);
if (!token || !chiave) {
  console.error("Servono TELEGRAM_BOT_TOKEN e OPENROUTER_API_KEY (ambiente o file .env).");
  process.exit(1);
}
const dip = {
  sala: new Sala(datiSala as unknown as DatiSala),
  store: new FileStore(process.env.CARTELLA_DATI ?? "dati"),
  chiama: clientOpenRouter({ chiave, modello: process.env.OPENROUTER_MODEL ?? MODELLO_DEFAULT, sforzo: SFORZO_DEFAULT }),
  traccia: process.argv.includes("--verbose") ? (e: unknown) => console.error("  [strumento]", JSON.stringify(e)) : undefined,
};
const cfg = { token, ammessi, disegna: disegnaPng };
await impostaComandi(cfg);
console.log(ammessi.length ? `Bot in ascolto per le chat: ${ammessi.join(", ")}` : "Nessuna chat autorizzata: scrivi al bot e qui compare il tuo id.");
let offset = (await dip.store.ultimoUpdate()) + 1;
for (;;) {
  try {
    for (const u of await leggiAggiornamenti(cfg, offset)) {
      offset = u.update_id + 1;
      const e = await gestisciUpdate(dip, cfg, u);
      console.log(`update ${u.update_id}: ${e.stato}${e.motivo ? ` (${e.motivo})` : ""}`);
    }
  } catch (e) {
    console.error(String(e));
    await new Promise((r) => setTimeout(r, 3000));
  }
}
