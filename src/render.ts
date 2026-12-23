import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { DailyDigest } from "./notifications.ts";

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function describeFormat(format: string, count: number): string {
  const amount = count === 1 ? "one" : String(count);
  const plural = count === 1 ? "" : "s";
  switch (format) {
    case "VHS":
    case "MiniDV":
      return `${amount} ${format} tape${plural}`;
    case "8mm film":
      return `${amount} reel${plural} of 8mm film`;
    case "photos":
      return `${amount} ${count === 1 ? "batch" : "batches"} of photos`;
    default:
      return `${amount} ${format}`;
  }
}

function inventoryNote({ inventory, totalItems, digitized }: DailyDigest): string {
  if (!inventory) return "";

  const formats = Object.entries(inventory)
    .filter(([, count]) => count > 0)
    .map(([format, count]) => describeFormat(format, count));
  if (!formats.length) return "";

  const list = escapeHtml(new Intl.ListFormat("en-US").format(formats));
  const photos = inventory.photos ? " Each batch counts as one item." : "";

  if (digitized > 0 || formats.length === 1) {
    return `<p>We counted ${list} in your box.${photos}</p>`;
  }

  return `<p>We counted <strong>${totalItems} items</strong> in your box, including ${list}.${photos}</p>`;
}

function subject({ kind, digitized, totalItems }: DailyDigest): string {
  switch (kind) {
    case "inventory":
      return `${totalItems} ${totalItems === 1 ? "item" : "items"} in your box`;
    case "started":
    case "progress":
      return totalItems
        ? `${digitized} of ${totalItems} items digitized`
        : "We’ve started digitizing your items";
    case "complete":
      return totalItems === 1 ? "We’ve digitized your item" : "We’ve finished digitizing your items";
  }
}

function progressNote({ kind, digitized, totalItems }: DailyDigest): string {
  if (digitized === 0) return "";
  if (kind === "complete") {
    const items = digitized === 1 ? "your item" : `all ${digitized} items in your box`;
    return `<p>We’ve finished digitizing <strong>${items}</strong>.</p>`;
  }
  if (!totalItems) return "<p>We’ve started digitizing the items you sent us.</p>";

  return `<p>We’ve digitized <strong>${digitized} of the ${totalItems} items</strong> in your box.</p>
    <div class="track" role="progressbar" aria-label="Items digitized"
         aria-valuemin="0" aria-valuenow="${digitized}" aria-valuemax="${totalItems}">
      <div style="width: ${100 * digitized / totalItems}%"></div>
    </div>`;
}

export function renderDigest(digest: DailyDigest): string {
  const order = "Order #" + escapeHtml(digest.orderId.replace(/^ord_/, ""));
  const title = `${order} · ${subject(digest)}`;
  const day = new Date(digest.date).toLocaleDateString("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  });
  const next = digest.digitized === 0
    ? "We’ll keep you posted as we work through your box."
    : "Once your memories are ready, you’ll find them in your online library.";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${title}</title>
  <style>
    :root {
      color-scheme: light dark;
      --ink: light-dark(#3f332b, #f6eee1);
      --muted: light-dark(#6a6057, #ccc1b2);
      --accent: light-dark(#874426, #f2b592);
      --edge: light-dark(#e3dcd1, #514a42);
    }
    body { margin: 0; padding: 32px 12px; background: light-dark(#f4f2ee, #1d1b19); color: var(--ink); }
    main { max-width: 535px; margin: auto; background: light-dark(#fffaf1, #2b2722);
      border: 1px solid var(--edge); border-radius: 12px; overflow: hidden; overflow-wrap: anywhere;
      font: 17.5px/1.54 Georgia, serif; box-shadow: 0 4px 16px #412b1410; }
    header { background: light-dark(#fffefd, #252320); border-bottom: 1px solid var(--edge); padding: 16px 38px 20px; }
    .row { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 6px 14px;
      color: var(--muted); font: 13px/1.4 "Segoe UI", Arial, sans-serif; }
    h1 { font: 600 15px/1.4 "Segoe UI", Arial, sans-serif; margin: 8px 0 0; }
    .note { padding: 24px 38px 30px; }
    .note p:first-child { margin-top: 0; }
    .brand { font-size: 24px; letter-spacing: -1.25px; }
    strong, .brand { color: var(--accent); }
    p { margin: 16px 0 0; }
    .track { margin: 17px 0 19px; border-radius: 5px; background: light-dark(#ebdecc, #54443a); }
    .track div { height: 5px; border-radius: inherit; background: light-dark(#a25734, #eca37b); }
    footer { margin-top: 23px; }
    footer span { display: block; color: var(--muted); font: 13px/1.5 "Segoe UI", Arial, sans-serif; }
    @media (max-width: 480px) {
      body { padding: 12px 8px; }
      header, .note { padding: 18px 20px; }
      main { font-size: 16px; }
    }
  </style>
</head>
<body>
  <main>
    <header>
      <div class="row"><b class="brand">Legacybox</b><time datetime="${escapeHtml(digest.date)}">${day}</time></div>
      <h1>${title}</h1>
    </header>
    <div class="note">
      <p>Hi,</p>
      ${inventoryNote(digest)}
      ${progressNote(digest)}
      <p>${next}</p>
      <footer><em>The Legacybox team</em><span>Chattanooga, Tennessee</span></footer>
    </div>
  </main>
</body>
</html>
`;
}

export function writeDigests(digests: DailyDigest[], directory: string): void {
  mkdirSync(directory, { recursive: true });
  for (const digest of digests) {
    const filename = `${encodeURIComponent(digest.date)}-${encodeURIComponent(digest.orderId)}.html`;
    writeFileSync(join(directory, filename), renderDigest(digest), "utf8");
  }
}
