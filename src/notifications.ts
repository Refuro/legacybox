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

export function getOrderNotifications(events: OrderEvent[]): OrderNotification[] {
  const highestStageByOrder = new Map<string, number>();
  const notifications: OrderNotification[] = [];

  for (const event of events) {
    // Item problems are independent of the order's progress.
    if (event.type === "item_needs_attention") {
      continue;
    }

    const stage = stageRank[event.type];
    const previousStage = highestStageByOrder.get(event.order_id) ?? 0;

    if (stage === undefined || stage <= previousStage) {
      continue;
    }

    // Even a silent stage, like counting the items, makes an earlier receipt stale.
    highestStageByOrder.set(event.order_id, stage);

    switch (event.type) {
      case "box_received":
        notifications.push({ event, message: "We've received your box." });
        break;
      case "order_ready":
        notifications.push({ event, message: "Your memories are ready to view in your online library." });
        break;
      case "box_shipped_back":
        notifications.push({ event, message: "Your originals are on their way home." });
        break;
    }
  }

  return notifications;
}
