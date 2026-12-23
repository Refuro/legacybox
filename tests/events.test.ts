import { expect, test } from "vitest";
import { deduplicateEvents, getDigitizedItemsByOrder, readEvents } from "../src/events.ts";

test("reads all 134 deliveries, including the repeated ready event", () => {
  const events = readEvents();

  expect(events).toHaveLength(134);
  expect(events.filter(event => event.event_id === "evt_0125")).toHaveLength(2);
});

test("preserves arrival order even when a box receipt arrives after its ready event", () => {
  const events = readEvents();

  expect(events[0].event_id).toBe("evt_0112");
  expect(events[35]).toMatchObject({ order_id: "ord_1042", type: "order_ready" });
  expect(events[40]).toMatchObject({ order_id: "ord_1042", type: "box_received" });
  expect(events.at(-1)?.event_id).toBe("evt_0110");
});

test("keeps one delivery per event ID, even when duplicates are separated", () => {
  const events = deduplicateEvents(readEvents());

  expect(events).toHaveLength(126);
  expect(events.filter(event => event.event_id === "evt_0125")).toHaveLength(1);
  expect(events.filter(event => event.event_id === "evt_0067")).toHaveLength(1);
});

test("deduplication keeps the first delivery and preserves arrival order", () => {
  const [receipt, inventory] = readEvents();
  const retry = { ...inventory };

  const unique = deduplicateEvents([inventory, receipt, retry]);

  expect(unique).toEqual([inventory, receipt]);
  expect(unique[0]).toBe(inventory);
});

test("counts the same item ID independently in each order", () => {
  const items = getDigitizedItemsByOrder(readEvents());

  expect(items.get("ord_2001")?.size).toBe(10);
  expect(items.get("ord_1042")?.size).toBe(6);
  expect(items.get("ord_1043")?.size).toBe(96);

  for (const orderItems of items.values()) {
    expect(orderItems).toContain("itm_1");
  }
});

test("counts a digitized item once even under two different event IDs", () => {
  const [item] = readEvents().filter(event => event.type === "item_digitized");
  const repeat = { ...item, event_id: "evt_retry" };

  const items = getDigitizedItemsByOrder([item, repeat]);

  expect(items.get(item.order_id)).toEqual(new Set([item.data.item_id]));
});

test("only counts an item needing attention after it is digitized", () => {
  const events = readEvents();
  const weddingDigitized = events.findIndex(event => event.event_id === "evt_0009");

  const before = getDigitizedItemsByOrder(events.slice(0, weddingDigitized));
  const after = getDigitizedItemsByOrder(events);

  expect(before.get("ord_1042")).not.toContain("itm_3");
  expect(after.get("ord_1042")).toContain("itm_3");
  expect(after.get("ord_1043")).not.toContain("itm_88");
});
