import { expect, test } from "vitest";
import { deduplicateEvents, readEvents, type OrderEvent } from "../src/events.ts";
import { getOrderNotifications } from "../src/notifications.ts";

const events = deduplicateEvents(readEvents());

function notifiedIds(arrivals: OrderEvent[]) {
  return getOrderNotifications(arrivals).map(({ event }) => event.event_id);
}

test("announces receipt, readiness and return shipping in arrival order", () => {
  expect(notifiedIds(events)).toEqual([
    "evt_0112", // 2001 received
    "evt_0125", // 2001 ready
    "evt_0013", // 1043 received
    "evt_0126", // 2001 shipped
    "evt_0011", // 1042 ready
    "evt_0012", // 1042 shipped
  ]);
});

test("matches each immediate message to the milestone the family reached", () => {
  const order = events.filter(event => event.order_id === "ord_2001");
  const messages = getOrderNotifications(order).map(update => update.message);

  expect(messages).toEqual([
    expect.stringMatching(/received your box/i),
    expect.stringMatching(/ready to view/i),
    expect.stringMatching(/on their way home/i),
  ]);
});

test("never sends a stale receipt after the order is ready", () => {
  const arrivals = events.filter(event => event.order_id === "ord_1042");

  expect(notifiedIds(arrivals)).toEqual(["evt_0011", "evt_0012"]);
});

test("never sends the same order milestone twice, even under a new event ID", () => {
  const order = events.filter(event => event.order_id === "ord_2001");
  const withRetries = order.flatMap(event => [
    event,
    { ...event, event_id: `retry_${event.event_id}` },
  ]);

  expect(notifiedIds(withRetries)).toEqual(["evt_0112", "evt_0125", "evt_0126"]);
});

test("a late quality check cannot reopen an already announced ready stage", () => {
  const [ready, qualityCheck] = events.filter(event =>
    event.order_id === "ord_2001" &&
    (event.type === "order_ready" || event.type === "order_quality_checked")
  );
  const readyAgain = { ...ready, event_id: "evt_ready_again" };

  expect(notifiedIds([ready, qualityCheck, readyAgain])).toEqual(["evt_0125"]);
});

test.each(["items_counted", "item_digitized", "order_quality_checked"])(
  "a receipt arriving after %s is already stale",
  stage => {
    const arrivals = events.filter(event =>
      event.order_id === "ord_1042" && (event.type === stage || event.type === "box_received")
    );

    expect(notifiedIds(arrivals)).toEqual([]);
  },
);

test("a shipped order cannot announce a late ready event", () => {
  const [ready, shipped] = events.filter(event =>
    event.order_id === "ord_1042" &&
    (event.type === "order_ready" || event.type === "box_shipped_back")
  );

  expect(notifiedIds([shipped, ready])).toEqual(["evt_0012"]);
});
