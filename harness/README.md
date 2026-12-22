# Harness dell'agente di sala (senza solver)

L'agente (un modello via OpenRouter) gestisce prenotazioni e sala chiamando degli **strumenti**; il codice controlla le
regole dure e scrive lo stato solo se il piano del turno è ammesso. Sostituisce il motore CP-SAT per la sala vera.

## Come funziona

- `src/sala.ts`: la sala letta dalla piantina (`../olimpo/piantina.html`, unica fonte), tavoli, pezzi dei blocchi, tavolo lungo.
- `src/validatore.ts`: regole dure per un turno (posti, un solo gruppo per posto, lungo 20 oppure 8+8, pezzi dei blocchi
  contigui e senza sovrapposizioni), punteggio (posti vuoti ×10, divisioni dei blocchi ×4) e dimostrazione di "turno
  pieno" per conteggio.
- `src/strumenti.ts`: `piantina`, `turno_per_orario`, `stato_serata`, `riepilogo`, `cerca_posto`, `verifica_piano`,
  `registra`, `annulla`, `modifica`, `fissa`, `libera`, `memorizza_bozza`, `cancella_bozza`.
- `src/deroghe.ts`: regole che può rompere solo il proprietario. Tavoli grandi ai gruppi piccoli (soglie in
  `../olimpo/impostazioni.json`: 10 da 6 persone, 11 da 7) e passaggio del cameriere. Il codice accetta la conferma solo
  se la domanda è di un messaggio precedente, per la stessa richiesta e da meno di 15 minuti.
- `src/passaggi.ts` + `src/geometria.ts`: per ogni modo di dividere i blocchi, dove spostare i pezzi (al massimo 1,5 m)
  perché restino 80 cm da bordo a bordo dei tavoli, sedie escluse. Si calcola con `npm run genera` (circa un minuto, poi
  resta in memoria finché la sala non cambia). Dove il disegno è già più stretto, il pezzo non peggiora la distanza.
- `src/mappa.ts` + `src/immagine.ts`: la sala della serata, un'immagine per turno (`/piantina`, pulsanti, `mostra_piantina`).
  Dopo ogni modifica parte da sola quella dei turni cambiati.
- `src/agente.ts`: il giro messaggio → strumenti → risposta (tetto di 8 giri), storia breve, bozza in sospeso che scade
  dopo 15 minuti. Il prompt include le regole di `../agente/regole.md`.
- `src/openrouter.ts`: client OpenRouter (fetch). `src/store.ts` (memoria) e `src/store-file.ts` (file JSON, prove locali).

Regole che il codice fa rispettare, qualunque cosa dica il modello: nessuna scrittura se il piano non passa il
validatore; una prenotazione fissata dal proprietario non si sposta da un riordino; cambiare turno richiede il sì del
cliente; "pieno" è dimostrato solo se lo dice `cerca_posto` (`dimostrato_pieno`); data non passata ed entro 90 giorni.

## Telegram e Cloudflare

- `src/telegram.ts`: legge gli aggiornamenti, risponde, spezza i messaggi lunghi, mostra le domande dell'agente come
  **pulsanti**. Risponde **solo alle chat in `OWNER_CHAT_IDS`** (le altre sono ignorate in silenzio) e **scarta gli
  aggiornamenti già visti** (`update_id`, segnato prima di elaborare, così un rinvio non registra due volte).
- `src/telegram-polling.ts`: bot in long polling per le prove in locale, senza indirizzo pubblico.
- `src/worker.ts` + `src/app.ts` + `wrangler.toml`: Worker che riceve il webhook (controlla il segreto), risponde 200 subito
  e passa l'aggiornamento a un **Durable Object** unico (`Olimpo`, SQLite) che tiene lo stato; `src/coda.ts` fa
  eseguire un messaggio alla volta, così due messaggi non scrivono insieme la stessa serata.
- `scripts/webhook.mjs`: imposta o toglie il webhook di Telegram.

## Uso

```bash
npm install
npm test                      # genera i file dalle fonti e lancia i test
npm run typecheck             # progetto Node + progetto Worker

# prove in locale
OPENROUTER_API_KEY=... npm run chat -- --verbose                      # chat da terminale
npm run telegram      # legge TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_IDS e OPENROUTER_API_KEY dall'ambiente o da .env (mai nel git)

# Cloudflare (piano gratuito)
npx wrangler secret put TELEGRAM_BOT_TOKEN      # idem: TELEGRAM_WEBHOOK_SECRET, OPENROUTER_API_KEY, OWNER_CHAT_IDS
npm run deploy
TELEGRAM_BOT_TOKEN=... TELEGRAM_WEBHOOK_SECRET=... node scripts/webhook.mjs imposta https://olimpo-agente.<account>.workers.dev/telegram
```

Per le prove in locale con Worker: `.dev.vars` (nel `.gitignore`) con gli stessi nomi dei segreti, poi `npm run dev`.
Il modello si cambia con `OPENROUTER_MODEL` (default `openai/gpt-6.1-terra`, ragionamento basso).

## Stato e limiti

- Provato con OpenRouter vero il 22/12/2026 (GPT-6.1 Terra): una ventina di messaggi, circa 0,003 $ l'uno. Il Worker è
  stato provato solo dentro `wrangler dev`, mai pubblicato.
- Su Cloudflare la piantina arriva come pagina HTML, non come immagine (il convertitore gira solo in Node).
- Il passaggio di 80 cm conta i bordi dei tavoli, non le sedie: con le sedie non ci starebbe nemmeno la sala di partenza.
- Differenza dal motore CP-SAT: qui un blocco può avere un pezzo usato e il resto vuoto (il motore obbligava a riunire
  il resto); il pezzo vuoto resta libero per un'altra prenotazione.
- `cerca_posto` prova al più **uno spostamento**: non è una ricerca esaustiva, per questo "non trovato" non vuol dire "pieno".
- Il tavolo si indica con il numero della piantina; `link_piantina` dà la sala vuota, `mostra_piantina` quella della serata.
- Lo stato non ha pulizia: le serate passate restano nello storage del Durable Object.
