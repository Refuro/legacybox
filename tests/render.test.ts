import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { deduplicateEvents, readEvents } from "../src/events.ts";
import { getOrderNotifications, type DailyDigest } from "../src/notifications.ts";
import { renderDigest, writeDigests } from "../src/render.ts";

const { digests } = getOrderNotifications(deduplicateEvents(readEvents()));
const progress = digests.find(digest => digest.kind === "progress")!;

test("the progress note shows the order, UTC date and current count with a proportional bar", () => {
  const html = renderDigest(progress);

  expect(html).toContain("<h1>Order #1043 · 78 of 142 items digitized</h1>");
  const visible = html.split("<body>")[1];
  expect(visible.match(/Order #1043/g)).toHaveLength(1);
  expect(visible.match(/>Legacybox</g)).toHaveLength(1);
  expect(visible.match(/Chattanooga/g)).toHaveLength(1);
  expect(html).toContain("Dec 5, 2026");
  expect(html).toContain("78 of the 142 items");
  expect(html).toContain('role="progressbar"');
  expect(html).toContain('aria-valuenow="78"');
  expect(html).toContain('aria-valuemax="142"');
  expect(html).toMatch(/width:\s*54\.9\d*%/);
  expect(html).not.toMatch(/38 more|since our last update|halfway|<script/i);
});

test("inventory lists only present formats and explains photo batches without showing zero progress", () => {
  const box = digests.find(digest => digest.orderId === "ord_1042" && digest.inventory)!;
  const html = renderDigest({ ...box, inventory: { ...box.inventory, MiniDV: 0 } });

  expect(html).toContain("<strong>6 items</strong>");
  expect(html).not.toContain("MiniDV");
  expect(html).toContain("4 VHS tapes");
  expect(html).toContain("one reel of 8mm film");
  expect(html).toContain("one batch of photos");
  expect(html).toMatch(/each batch counts as one item/i);
  expect(html).not.toMatch(/0 of 6|role="progressbar"|when we’ve started/i);
  expect(renderDigest(digests[0])).toContain("2 MiniDV tapes");
});

test("the first progress email leads with the known count and shows the actual bar width", () => {
  const start = digests.find(digest => digest.orderId === "ord_2001" && digest.kind === "started")!;
  const html = renderDigest(start);

  expect(html).toContain("<h1>Order #2001 · 9 of 10 items digitized</h1>");
  expect(html).toContain("9 of the 10 items");
  expect(html).toMatch(/width:\s*90%/);
  expect(html).not.toMatch(/we’ve started|halfway/i);
});

test("a start without inventory makes no claim about the total or percentage", () => {
  const html = renderDigest({ ...progress, kind: "started", digitized: 1, totalItems: undefined });

  expect(html).toMatch(/<p>We’ve started digitizing/i);
  expect(html).not.toMatch(/role="progressbar"|1 of |undefined|NaN|halfway/i);
});

test("late inventory and known progress appear together without promising a future start", () => {
  const html = renderDigest({
    ...progress, kind: "inventory", inventory: { VHS: 12 }, totalItems: 12, digitized: 2,
  });

  expect(html).toContain("12 VHS tapes");
  expect(html).toContain("2 of the 12 items");
  expect(html).toContain('role="progressbar"');
  expect(html).not.toMatch(/when we’ve started/i);
});

test("late inventory cannot promise a future start after the only success needs repair", () => {
  const events = readEvents();
  const count = events.find(event => event.event_id === "evt_0002")!;
  const repair = events.find(event => event.event_id === "evt_0005")!;
  const wedding = events.find(event => event.event_id === "evt_0009")!;
  const earlierSuccess = { ...wedding, occurred_at: "2026-12-02T21:10:00Z" };

  const { digests } = getOrderNotifications([earlierSuccess, repair, count]);

  expect(digests.map(digest => digest.kind)).toEqual(["started", "inventory"]);
  expect(digests[1].digitized).toBe(0);
  const html = renderDigest(digests[1]);
  expect(html).toContain("We’ll keep you posted");
  expect(html).not.toMatch(/when we’ve started/i);
});

test("all four formats fit in one inventory sentence alongside one progress bar", () => {
  const html = renderDigest({
    ...progress,
    kind: "started",
    inventory: { VHS: 4, MiniDV: 2, "8mm film": 1, photos: 1 },
    totalItems: 8,
    digitized: 2,
  });

  const note = html.split("</header>")[1];
  expect(note).toContain("4 VHS tapes, 2 MiniDV tapes, one reel of 8mm film, and one batch of photos");
  expect(note).toContain("2 of the 8 items");
  expect(note.match(/8 items/g)).toHaveLength(1);
  expect(html.match(/role="progressbar"/g)).toHaveLength(1);
  expect(note).toContain("Once your memories are ready, you’ll find them in your online library.");
  expect(note).not.toMatch(/another email/i);
});

test("completion distinguishes digitization from library access without promising another email", () => {
  const html = renderDigest({ ...progress, kind: "complete", digitized: 6, totalItems: 6 });

  expect(html).toMatch(/all 6 items/i);
  expect(html).toMatch(/once your memories are ready.*online library/i);
  expect(html).not.toMatch(/6 of (the )?6|ready to view now|you can now|another email/i);
});

test("order numbers and format names are escaped as text", () => {
  const digest: DailyDigest = {
    ...progress,
    orderId: "ord_A&B<42>",
    kind: "inventory",
    inventory: { "Film & <video>": 1 },
    totalItems: 1,
    digitized: 0,
  };
  const html = renderDigest(digest);

  expect(html).toContain("Order #A&amp;B&lt;42&gt;");
  expect(html).toContain("Film &amp; &lt;video&gt;");
  expect(html).not.toMatch(/A&B<42>|<video>/);
});

test("the sample writes one repeatable HTML file per scheduled order and day", ({ onTestFinished }) => {
  const temp = mkdtempSync(join(tmpdir(), "legacybox-"));
  onTestFinished(() => rmSync(temp, { recursive: true, force: true }));
  const output = join(temp, "digests");

  writeDigests(digests, output);
  const files = readdirSync(output).sort();
  expect(files).toEqual([
    "2026-11-30-ord_2001.html",
    "2026-12-01-ord_1042.html",
    "2026-12-01-ord_2001.html",
    "2026-12-02-ord_1042.html",
    "2026-12-03-ord_1043.html",
    "2026-12-04-ord_1043.html",
    "2026-12-05-ord_1043.html",
  ]);

  const contents = files.map(file => readFileSync(join(output, file), "utf8"));
  expect(contents[1]).toContain("Order #1042");
  expect(contents[2]).toContain("Order #2001");
  expect(contents.at(-1)).toContain("78 of the 142 items");

  writeDigests(digests, output);
  expect(readdirSync(output).sort()).toEqual(files);
  expect(files.map(file => readFileSync(join(output, file), "utf8"))).toEqual(contents);
});
