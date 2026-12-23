import { deduplicateEvents, getDigitizedItemsByOrder, readEvents } from "./events.ts";
import { getOrderNotifications } from "./notifications.ts";

const events = readEvents();
const uniqueEvents = deduplicateEvents(events);
const itemsByOrder = getDigitizedItemsByOrder(uniqueEvents);

console.log(`Read ${events.length} events from events.json. ${uniqueEvents.length} unique events.`);
for (const [orderId, items] of itemsByOrder) {
  console.log(`${orderId}: ${items.size} items digitized`);
}

for (const { event, message } of getOrderNotifications(uniqueEvents)) {
  console.log(`Immediate [${event.order_id} / ${event.event_id}] ${message}`);
}
