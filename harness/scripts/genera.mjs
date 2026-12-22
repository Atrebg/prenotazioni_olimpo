// Genera i file letti dall'harness a partire dalle fonti uniche del repository:
// - ../olimpo/piantina.html  -> src/generato/sala.json (il blocco <script id="sala"> della piantina; l'editor
//   ne riscrive una copia dentro una stringa JavaScript, per questo il tag deve stare a inizio riga)
// - ../olimpo/impostazioni.json -> minimo di persone per i tavoli grandi e passaggio del cameriere, dentro sala.json;
//   da qui si calcola anche dove spostare i pezzi dei blocchi divisi (src/passaggi.ts)
// - ../agente/regole.md      -> src/generato/regole.ts (testo delle regole, per il prompt)
import { existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { calcolaDisposizioni } from "../src/passaggi.ts";

const qui = dirname(fileURLToPath(import.meta.url));
const radice = join(qui, "..", "..");
const fuori = join(qui, "..", "src", "generato");
mkdirSync(fuori, { recursive: true });

const html = readFileSync(join(radice, "olimpo", "piantina.html"), "utf-8");
const blocchi = [...html.matchAll(/^<script type="application\/json" id="sala">([\s\S]*?)<\/script>/gm)];
if (blocchi.length !== 1) throw new Error(`piantina.html: atteso un blocco id="sala", trovati ${blocchi.length}`);
const sala = JSON.parse(blocchi[0][1]);
sala.impostazioni = JSON.parse(readFileSync(join(radice, "olimpo", "impostazioni.json"), "utf-8"));
// il calcolo dura circa un minuto: si rifà solo se cambiano la sala, le impostazioni o il codice che lo fa
const codice = ["passaggi.ts", "geometria.ts"].map((f) => readFileSync(join(qui, "..", "src", f), "utf-8")).join("");
const impronta = createHash("sha256").update(JSON.stringify(sala) + codice).digest("hex");
const memoria = join(fuori, "disposizioni.json");
const prima = existsSync(memoria) ? JSON.parse(readFileSync(memoria, "utf-8")) : {};
if (prima.impronta === impronta) sala.disposizioni = prima.disposizioni;
else {
  console.log("calcolo i passaggi tra i tavoli: circa un minuto, solo questa volta");
  sala.disposizioni = calcolaDisposizioni(sala, sala.impostazioni.passaggio_cm);
  writeFileSync(memoria, JSON.stringify({ impronta, disposizioni: sala.disposizioni }));
}
writeFileSync(join(fuori, "sala.json"), JSON.stringify(sala));

const regole = readFileSync(join(radice, "agente", "regole.md"), "utf-8").replace(/\r\n/g, "\n");
writeFileSync(join(fuori, "regole.ts"), `export const REGOLE = ${JSON.stringify(regole)};\n`);
const strette = Object.values(sala.disposizioni).filter((d) => !d).length;
console.log(`passaggio ${sala.impostazioni.passaggio_cm} cm: ${strette} divisioni su ${Object.keys(sala.disposizioni).length} non lo lasciano`);
console.log(`generato: ${sala.tavoli.length} tavoli, ${sala.turni.length} turni, regole ${regole.length} caratteri`);
