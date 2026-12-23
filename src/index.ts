import { deduplicateEvents, getDigitizedItemsByOrder, readEvents } from "./events.ts";

const events = readEvents();
const uniqueEvents = deduplicateEvents(events);
const itemsByOrder = getDigitizedItemsByOrder(uniqueEvents);

console.log(`Read ${events.length} events from events.json. ${uniqueEvents.length} unique events.`);
for (const [orderId, items] of itemsByOrder) {
  console.log(`${orderId}: ${items.size} items digitized`);
}
