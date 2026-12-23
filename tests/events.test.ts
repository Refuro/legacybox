import { expect, test } from "vitest";
import { readEvents } from "../src/events.ts";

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
