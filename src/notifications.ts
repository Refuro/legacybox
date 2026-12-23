import type { OrderEvent } from "./events.ts";

const stageRank = {
  box_received: 1,
  items_counted: 2,
  item_digitized: 3,
  order_quality_checked: 4,
  order_ready: 5,
  box_shipped_back: 6,
};

type OrderNotification = {
  event: OrderEvent;
  message: string;
};

type ProblemEvent = Extract<OrderEvent, { type: "item_needs_attention" }>;
type ItemEvent = ProblemEvent | Extract<OrderEvent, { type: "item_digitized" }>;

type OrderState = {
  stage: number;
  totalItems?: number;
  completionAnnounced: boolean;
  latestByItem: Map<string, ItemEvent>;
};

function describeItem({ format, label }: ItemEvent["data"]): string {
  const medium = format === "VHS" || format === "MiniDV" ? `${format} tape` : format;
  if (label) return `your “${label}” ${medium}`;
  if (format === "photos") return "a batch of your photos";
  return `one of your ${medium}s`;
}

function describeProblem(event: ProblemEvent, stage: number): string {
  const item = describeItem(event.data);
  switch (event.data.reason) {
    case "tape_broken_repairing":
      if (stage >= stageRank.order_ready) {
        return `Our team found a break in ${item} and began a repair.`;
      }
      return `We found a break in ${item}. Our team is working on a repair.`;
    case "cannot_play_mold":
      return `We couldn't play ${item} because of mold.`;
    default:
      return `We found a problem with ${item}.`;
  }
}

function processItem(order: OrderState, event: ItemEvent): string | undefined {
  const previous = order.latestByItem.get(event.data.item_id);

  // Compare times only for this item. A late report must not undo a newer outcome.
  if (previous && Date.parse(event.occurred_at) <= Date.parse(previous.occurred_at)) {
    return;
  }

  // A blank label on a later event shouldn't erase a name the family recognizes.
  if (!event.data.label && previous?.data.label) {
    event = structuredClone(event);
    event.data.label = previous.data.label;
  }
  order.latestByItem.set(event.data.item_id, event);

  if (event.type === "item_needs_attention") {
    if (previous?.type === "item_needs_attention" && previous.data.reason === event.data.reason) {
      return;
    }

    // The team could only inspect the item after receiving the box.
    order.stage = Math.max(order.stage, stageRank.box_received);
    return describeProblem(event, order.stage);
  }

  order.stage = Math.max(order.stage, stageRank.item_digitized);
  if (previous?.type !== "item_needs_attention") return;

  const item = describeItem(event.data);
  const recovery = `We were able to digitize ${item}.`;
  const allDigitized =
    order.latestByItem.size === order.totalItems &&
    [...order.latestByItem.values()].every(item => item.type === "item_digitized");

  if (allDigitized && !order.completionAnnounced && order.stage < stageRank.order_ready) {
    order.completionAnnounced = true;
    if (order.totalItems === 1) return `${recovery} Digitization is complete.`;
    return `${recovery} That completes all ${order.totalItems} items in your box.`;
  }
  return recovery;
}

function readyMessage(order: OrderState): string {
  const messages = ["Your memories are ready to view in your online library."];

  // A delayed success can make a final count inaccurate.
  for (const item of order.latestByItem.values()) {
    if (item.type === "item_needs_attention") {
      messages.push(describeProblem(item, order.stage));
    }
  }

  return messages.join(" ");
}

function processEvent(order: OrderState, event: OrderEvent): string | undefined {
  // Check each item even when the overall order stage hasn't changed.
  if (event.type === "item_needs_attention" || event.type === "item_digitized") {
    return processItem(order, event);
  }

  if (event.type === "items_counted") {
    order.totalItems ??= Object.values(event.data.counts).reduce((sum, count) => sum + count, 0);
  }

  const stage = stageRank[event.type];
  if (stage === undefined || stage <= order.stage) return;
  order.stage = stage;

  switch (event.type) {
    case "box_received":
      return "We've received your box.";
    case "order_ready":
      return readyMessage(order);
    case "box_shipped_back":
      return "Your originals are on their way home.";
  }
}

export function getOrderNotifications(events: OrderEvent[]): OrderNotification[] {
  const orders = new Map<string, OrderState>();
  const notifications: OrderNotification[] = [];

  for (const event of events) {
    let order = orders.get(event.order_id);
    if (!order) {
      order = { stage: 0, completionAnnounced: false, latestByItem: new Map() };
      orders.set(event.order_id, order);
    }

    const message = processEvent(order, event);
    if (message) notifications.push({ event, message });
  }

  return notifications;
}
