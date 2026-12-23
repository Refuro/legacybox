import { expect, test } from "vitest";
import { deduplicateEvents, readEvents, type OrderEvent } from "../src/events.ts";
import { getOrderNotifications } from "../src/notifications.ts";

const events = deduplicateEvents(readEvents());
const order = { order_id: "ord_1042", customer_id: "cus_77" };

function inventory(total: number): OrderEvent {
  return {
    ...order,
    event_id: "inventory",
    type: "items_counted",
    occurred_at: "2026-12-01T09:00:00Z",
    data: { counts: { VHS: total } },
  };
}

function digitized(item: number, day = 1): Extract<OrderEvent, { type: "item_digitized" }> {
  return {
    ...order,
    event_id: `success_${item}`,
    type: "item_digitized",
    occurred_at: new Date(Date.UTC(2026, 11, day, 12)).toISOString(),
    data: { item_id: `itm_${item}`, format: "VHS", label: "" },
  };
}

test("the sample schedules seven digests with the current totals for each order and day", () => {
  const { digests } = getOrderNotifications(events);

  expect(digests.map(digest => [
    digest.date, digest.orderId, digest.kind, digest.digitized, digest.totalItems,
  ])).toEqual([
    ["2026-11-30", "ord_2001", "inventory", 0, 10],
    ["2026-12-01", "ord_2001", "started", 9, 10],
    ["2026-12-01", "ord_1042", "inventory", 0, 6],
    ["2026-12-02", "ord_1042", "started", 5, 6],
    ["2026-12-03", "ord_1043", "inventory", 0, 142],
    ["2026-12-04", "ord_1043", "started", 40, 142],
    ["2026-12-05", "ord_1043", "progress", 78, 142],
  ]);
  expect(digests[2].inventory).toEqual({ VHS: 4, "8mm film": 1, photos: 1 });
  expect(digests[3].inventory).toBeUndefined();
});

test("sends at most one digest per order per day, even when one customer has two orders", () => {
  const otherOrder = { ...inventory(10), event_id: "other_inventory", order_id: "ord_1043" };
  const { digests } = getOrderNotifications([
    inventory(4), otherOrder, digitized(1), digitized(2), digitized(3),
  ]);

  expect(digests).toHaveLength(2);
  expect(digests[0]).toMatchObject({ orderId: "ord_1042", inventory: { VHS: 4 }, digitized: 3 });
  expect(digests[1]).toMatchObject({ orderId: "ord_1043", inventory: { VHS: 10 }, kind: "inventory" });
});

test("one item a day out of 100 only announces the start and four milestones", () => {
  const items = Array.from({ length: 100 }, (_, i) => digitized(i + 1, i + 1));
  const { digests } = getOrderNotifications([inventory(100), ...items]);

  expect(digests.map(digest => [digest.kind, digest.digitized])).toEqual([
    ["started", 1],
    ["progress", 25],
    ["progress", 50],
    ["progress", 75],
    ["complete", 100],
  ]);
});

test("106 of 142 stays below 75% until item 107, even though the percentage rounds up", () => {
  const first = Array.from({ length: 105 }, (_, i) => digitized(i + 1));
  const { digests } = getOrderNotifications([inventory(142), ...first, digitized(106, 2), digitized(107, 3)]);

  expect(digests.map(digest => digest.digitized)).toEqual([105, 107]);
});

test("a late milestone goes into the open UTC day without reopening yesterday", () => {
  const nextDay = {
    ...inventory(2),
    event_id: "other_inventory",
    order_id: "ord_1043",
    occurred_at: "2026-12-02T00:00:00Z",
  };
  const { digests } = getOrderNotifications([inventory(8), digitized(1), nextDay, digitized(2)]);

  const updates = digests.filter(digest => digest.orderId === order.order_id);
  expect(updates.map(digest => [digest.date, digest.digitized])).toEqual([
    ["2026-12-01", 1],
    ["2026-12-02", 2],
  ]);
});

test("inventory and item retries with new event IDs cannot trigger another digest", () => {
  const retry = { ...inventory(4), event_id: "recount", occurred_at: "2026-12-02T09:00:00Z" };
  const repeatedItem = { ...digitized(1, 2), event_id: "repeat_item" };
  const { digests } = getOrderNotifications([inventory(4), digitized(1), retry, repeatedItem]);

  expect(digests).toHaveLength(1);
  expect(digests[0].digitized).toBe(1);
});

test.each(["order_ready", "box_shipped_back"] as const)(
  "%s cancels pending progress and prevents later routine digests",
  type => {
    const terminal = { ...order, event_id: type, type, occurred_at: "2026-12-01T16:00:00Z", data: {} };
    const { digests } = getOrderNotifications([inventory(2), digitized(1), terminal, digitized(2, 2)]);

    expect(digests).toEqual([]);
  },
);

test("ordinary completion waits for the digest, including at the end of the file", () => {
  const { immediate, digests } = getOrderNotifications([inventory(2), digitized(1), digitized(2)]);

  expect(immediate).toEqual([]);
  expect(digests).toHaveLength(1);
  expect(digests[0]).toMatchObject({ kind: "complete", digitized: 2, totalItems: 2 });
});

const repair = events
  .filter(event => event.type === "item_needs_attention")
  .find(event => event.event_id === "evt_0005")!;
const wedding = events.find(event => event.event_id === "evt_0009")!;

test("an unresolved problem counts toward inventory but cannot count as a success", () => {
  const oldSuccess = { ...digitized(3), occurred_at: "2026-12-03T03:00:00Z" };
  const { digests } = getOrderNotifications([inventory(2), digitized(1, 3), repair, oldSuccess]);

  expect(digests.at(-1)).toMatchObject({ kind: "started", digitized: 1, totalItems: 2 });
});

test("when a tape reopens, progress reports the current successes without claiming a new item count", () => {
  const { digests } = getOrderNotifications([
    inventory(4), digitized(3), repair, digitized(1, 3), digitized(2, 3),
  ]);

  expect(digests.map(digest => digest.digitized)).toEqual([1, 2]);
  expect(digests[1]).toMatchObject({ kind: "progress", totalItems: 4 });
  expect(digests[1]).not.toHaveProperty("newlyDigitized");
});

test("a recovery alone covers the start, then the next digest waits for a milestone", () => {
  const { immediate, digests } = getOrderNotifications([
    inventory(12), repair, wedding, digitized(1, 4), digitized(2, 5),
  ]);

  expect(immediate.at(-1)?.message).toContain("Wedding");
  expect(digests.map(digest => [digest.kind, digest.digitized])).toEqual([
    ["inventory", 0],
    ["progress", 3],
  ]);
});

test("the first recovery still allows a milestone, inventory or another digitization through", () => {
  const countToday = { ...inventory(12), occurred_at: "2026-12-03T02:00:00Z" };
  const milestone = getOrderNotifications([inventory(4), repair, wedding]);
  const counted = getOrderNotifications([countToday, repair, wedding]);
  const twoTapes = getOrderNotifications([inventory(12), repair, digitized(1, 3), wedding]);

  expect(milestone.digests.at(-1)).toMatchObject({ kind: "progress", digitized: 1, totalItems: 4 });
  expect(counted.digests[0]).toMatchObject({ kind: "inventory", inventory: { VHS: 12 }, digitized: 1 });
  expect(twoTapes.digests.at(-1)).toMatchObject({ kind: "started", digitized: 2 });
});

test("a second repair cannot cause another tape's recovery to trigger a start digest", () => {
  const otherTape = digitized(1, 3);
  const otherRepair = {
    ...repair,
    event_id: "other_repair",
    data: { ...otherTape.data, reason: repair.data.reason },
  };
  const reopened = { ...repair, event_id: "reopened", occurred_at: "2026-12-03T21:00:00Z" };

  const { digests } = getOrderNotifications([
    inventory(12), repair, otherRepair, otherTape, wedding, reopened,
  ]);

  expect(digests.map(digest => digest.kind)).toEqual(["inventory"]);
});

test("a final recovery replaces the completion digest", () => {
  const { immediate, digests } = getOrderNotifications([inventory(2), digitized(1, 3), repair, wedding]);

  expect(immediate.at(-1)?.message).toContain("all 2 items");
  expect(digests.map(digest => digest.kind)).toEqual(["inventory"]);
});

test("when another tape finishes after recovery, only the digest announces completion", () => {
  const lastTape = { ...digitized(1), occurred_at: "2026-12-03T20:05:32Z" };
  const { immediate, digests } = getOrderNotifications([inventory(2), repair, wedding, lastTape]);

  expect(immediate.at(-1)?.message).toContain("Wedding");
  expect(immediate.at(-1)?.message).not.toMatch(/complet|all 2/i);
  expect(digests.at(-1)?.kind).toBe("complete");
});

test("a recovery cannot repeat completion already announced in a digest", () => {
  const { immediate, digests } = getOrderNotifications([inventory(1), digitized(3), repair, wedding]);

  expect(digests.map(digest => digest.kind)).toEqual(["complete"]);
  expect(immediate.at(-1)?.message).toContain("Wedding");
  expect(immediate.at(-1)?.message).not.toMatch(/complet/i);
});

test("a late inventory never delays the start or supplies a total for an earlier digest", () => {
  const { digests } = getOrderNotifications([digitized(1), digitized(2, 2), inventory(8)]);

  expect(digests).toHaveLength(2);
  expect(digests[0]).toMatchObject({ kind: "started", digitized: 1 });
  expect(digests[0].totalItems).toBeUndefined();
  expect(digests[1]).toMatchObject({ inventory: { VHS: 8 }, digitized: 2, totalItems: 8 });
});

test("a missing total allows one start without daily progress emails", () => {
  const { digests } = getOrderNotifications([digitized(1), digitized(2, 2), digitized(3, 3)]);

  expect(digests.map(digest => digest.kind)).toEqual(["started"]);
});

test("a late count can confirm completion after quality checks but before library readiness", () => {
  const checked = events.find(event => event.event_id === "evt_0010")!;
  const { digests } = getOrderNotifications([digitized(1), digitized(2), checked, inventory(2)]);

  expect(digests.map(digest => digest.kind)).toEqual(["started", "complete"]);
  expect(digests[1]).toMatchObject({
    date: "2026-12-04", inventory: { VHS: 2 }, digitized: 2, totalItems: 2,
  });
});

test("an immediate completion also cancels inventory counted that same day", () => {
  const count = { ...inventory(1), occurred_at: "2026-12-03T02:00:00Z" };
  const { immediate, digests } = getOrderNotifications([count, repair, wedding]);

  expect(immediate.at(-1)?.message).toMatch(/digitization is complete/i);
  expect(digests).toEqual([]);
});
