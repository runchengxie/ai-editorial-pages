import { escape } from "./render.ts";
import { eventLocales, locales, type Locale } from "./locales.ts";

function exact(
  v: unknown,
  fields: string[],
): asserts v is Record<string, unknown> {
  if (
    !v ||
    typeof v !== "object" ||
    Array.isArray(v) ||
    Object.keys(v).length !== fields.length ||
    !fields.every((f) => Object.hasOwn(v, f))
  )
    throw Error("unexpected projection fields");
}
function date(v: unknown) {
  if (typeof v !== "string" || new Date(v).toISOString() !== v)
    throw Error("UTC timestamp required");
  return new Date(v);
}
function copy(v: unknown) {
  if (
    typeof v !== "string" ||
    !v.trim() ||
    v.length > 280 ||
    /[<>\u0000-\u001f]/.test(v)
  )
    throw Error("invalid wording");
  return escape(v);
}
export function events(v: unknown, now: Date) {
  exact(v, ["schema", "reviewed_at", "items"]);
  if (
    v.schema !== "reviewed-events.v1" ||
    !Array.isArray(v.items) ||
    !v.items.length ||
    v.items.length > 100
  )
    throw Error("expected reviewed events");
  const reviewed = date(v.reviewed_at);
  if (reviewed > now || now.getTime() - reviewed.getTime() > 86400000)
    throw Error("expired review");
  const items = v.items
    .map((item: unknown) => {
      exact(item, ["source", "available", "en", "zh-CN", "disputed"]);
      if (
        typeof item.source !== "string" ||
        typeof item.disputed !== "boolean" ||
        item.source.length > 2000
      )
        throw Error("invalid source");
      const u = new URL(item.source);
      if (
        u.protocol !== "https:" ||
        u.username ||
        u.password ||
        u.search ||
        u.hash ||
        u.href !== item.source
      )
        throw Error("unsafe link");
      const available = date(item.available);
      if (available > reviewed) throw Error("future event");
      return {
        source: escape(u.href),
        available,
        en: copy(item.en),
        "zh-CN": copy(item["zh-CN"]),
        disputed: item.disputed,
      };
    })
    .sort((a, b) => b.available.getTime() - a.available.getTime());
  const files: Record<string, string> = {};
  for (const lang of ["en", "zh-CN"] as Locale[]) {
    const t = eventLocales[lang],
      other = lang === "en" ? "zh-CN" : "en";
    const format = (d: Date) =>
      d.toLocaleString(lang, {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "UTC",
      }) + " UTC";
    const feed = "events." + lang + ".xml";
    const link =
      "https://runchengxie.com/research-desk-pages/events." + lang + ".html";
    const label = (e: (typeof items)[number]) =>
      e.disputed ? "[" + t.disputed + "] " + e[lang] : e[lang];
    files["events." + lang + ".html"] =
      `<!doctype html><html lang="${lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${t.title} · Research Desk</title><link rel="stylesheet" href="style.css"><link rel="alternate" type="application/rss+xml" href="${feed}"><main><nav><a href="events.${other}.html">${t.other}</a> · <a href="${feed}">RSS</a></nav><h1>${t.title}</h1><p>${t.review} · ${format(reviewed)}</p>${items.map((e) => `<article><h2>${label(e)}</h2><p>${t.available} · ${format(e.available)} · <a href="${e.source}" rel="noreferrer">${locales[lang].read}</a></p></article>`).join("")}</main></html>`;
    files[feed] =
      `<?xml version="1.0" encoding="utf-8"?><rss version="2.0"><channel><title>${t.title}</title><link>${link}</link><description>Research Desk</description><language>${lang}</language>${items.map((e) => `<item><title>${label(e)}</title><link>${e.source}</link><pubDate>${e.available.toUTCString()}</pubDate></item>`).join("")}</channel></rss>`;
  }
  return files;
}
