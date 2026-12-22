// Da SVG a PNG con i caratteri del computer. Solo Node: su Cloudflare la piantina si manda come pagina HTML.
import { Resvg } from "@resvg/resvg-js";

export async function disegnaPng(svg: string): Promise<Uint8Array> {
  return new Resvg(svg, { fitTo: { mode: "width", value: 1600 }, font: { loadSystemFonts: true, defaultFontFamily: "Helvetica" } }).render().asPng();
}
