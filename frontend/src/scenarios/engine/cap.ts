// A DRAFT alert in CAP 1.2 (Common Alerting Protocol, OASIS), the format alerting systems such as India's SACHET
// are built on. The status is always "Draft" and the scope "Restricted": this app never issues an alert. An authorised
// officer would have to review it and send it through the official system.
import { isoIst, type Stage } from "./readiness";

export const CAP_NS = "urn:oasis:names:tc:emergency:cap:1.2";
export const CAP_SENDER = "prithvi-ai-prototype";

const SEVERITY: Record<Stage, string> = { routine: "Minor", ready: "Moderate", deploy: "Severe", emergency: "Extreme" };

export interface CapText {
  language: string; event: string; senderName: string; headline: string; description: string; instruction: string; areaDesc: string;
}
export interface CapInput {
  identifier: string;                         // no spaces, commas, "<" or "&"
  sent: Date;
  stage: Stage;
  bbox: [number, number, number, number];     // west, south, east, north
  texts: CapText[];                           // one per language
}

export function xmlEscape(s: string): string {
  return s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "")
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&apos;");
}

export function capXml(input: CapInput): string {
  const [w, s, e, n] = input.bbox;
  const polygon = [[s, w], [s, e], [n, e], [n, w], [s, w]].map(([lat, lon]) => `${Number(lat.toFixed(6))},${Number(lon.toFixed(6))}`).join(" ");
  const el = (name: string, value: string, pad: string) => `${pad}<${name}>${xmlEscape(value)}</${name}>`;
  const info = input.texts.map((x) => [
    "  <info>",
    el("language", x.language, "    "),
    el("category", "Met", "    "),
    el("event", x.event, "    "),
    el("responseType", input.stage === "routine" ? "Monitor" : "Prepare", "    "),
    el("urgency", "Future", "    "),
    el("severity", SEVERITY[input.stage], "    "),
    el("certainty", "Possible", "    "),
    el("senderName", x.senderName, "    "),
    el("headline", x.headline, "    "),
    el("description", x.description, "    "),
    el("instruction", x.instruction, "    "),
    "    <area>",
    el("areaDesc", x.areaDesc, "      "),
    el("polygon", polygon, "      "),
    "    </area>",
    "  </info>",
  ].join("\n"));
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<alert xmlns="${CAP_NS}">`,
    el("identifier", input.identifier.replace(/[\s,<&]+/g, "-"), "  "),
    el("sender", CAP_SENDER, "  "),
    el("sent", isoIst(input.sent), "  "),
    el("status", "Draft", "  "),
    el("msgType", "Alert", "  "),
    el("scope", "Restricted", "  "),
    el("restriction", "Planning draft for municipal officers. Not for public release.", "  "),
    el("note", "Draft made by a prototype from a simulated scenario. It is not an official warning.", "  "),
    ...info,
    "</alert>",
    "",
  ].join("\n");
}
