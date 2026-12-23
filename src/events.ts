import { readFileSync } from "node:fs";

type Item = {
  item_id: string;
  format: string;
  label: string;
};

type EventDetails =
  | { type: "box_received"; data: Record<string, never> }
  | { type: "items_counted"; data: { counts: Record<string, number> } }
  | { type: "item_digitized"; data: Item }
  | { type: "item_needs_attention"; data: Item & { reason: string } }
  | { type: "order_quality_checked"; data: Record<string, never> }
  | { type: "order_ready"; data: Record<string, never> }
  | { type: "box_shipped_back"; data: Record<string, never> };

export type OrderEvent = EventDetails & {
  event_id: string;
  order_id: string;
  customer_id: string;
  occurred_at: string;
};

export function readEvents(): OrderEvent[] {
  const file = new URL("../events.json", import.meta.url);
  const json = readFileSync(file, "utf8");

  // The array is in arrival order. Sorting by occurred_at would hide late events.
  return JSON.parse(json) as OrderEvent[];
}

export function deduplicateEvents(events: OrderEvent[]): OrderEvent[] {
  const eventsById = new Map<string, OrderEvent>();

  for (const event of events) {
    if (!eventsById.has(event.event_id)) {
      eventsById.set(event.event_id, event);
    }
  }

  return [...eventsById.values()];
}

export function getDigitizedItemsByOrder(events: OrderEvent[]): Map<string, Set<string>> {
  const itemsByOrder = new Map<string, Set<string>>();

  for (const event of events) {
    if (event.type !== "item_digitized") {
      continue;
    }

    // Item IDs are reused across orders, so each order needs its own set.
    let items = itemsByOrder.get(event.order_id);
    if (!items) {
      items = new Set<string>();
      itemsByOrder.set(event.order_id, items);
    }
    items.add(event.data.item_id);
  }

  return itemsByOrder;
}
