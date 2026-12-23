import { deduplicateEvents, getDigitizedItemsByOrder, readEvents } from "./events.ts";
import { getOrderNotifications } from "./notifications.ts";
import { writeDigests } from "./render.ts";

const events = readEvents();
const uniqueEvents = deduplicateEvents(events);
const itemsByOrder = getDigitizedItemsByOrder(uniqueEvents);

console.log(`Read ${events.length} events from events.json. ${uniqueEvents.length} unique events.`);
for (const [orderId, items] of itemsByOrder) {
  console.log(`${orderId}: ${items.size} distinct items with digitization events`);
}

const { immediate, digests } = getOrderNotifications(uniqueEvents);
for (const { event, message } of immediate) {
  console.log(`Immediate [${event.order_id} / ${event.event_id}] ${message}`);
}

for (const { date, orderId, kind, inventory, digitized, totalItems } of digests) {
  const details: string[] = [];
  if (inventory) details.push(`${totalItems} counted`);
  if (digitized > 0) {
    const total = totalItems === undefined ? "" : ` of ${totalItems}`;
    details.push(`${digitized}${total} digitized`);
  }
  console.log(`Digest [${date} / ${orderId}] ${kind} (${details.join(", ")})`);
}

writeDigests(digests, "digests");
console.log(`Wrote ${digests.length} HTML digests to digests/.`);
