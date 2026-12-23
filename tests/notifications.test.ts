import { expect, test } from "vitest";
import { deduplicateEvents, readEvents, type OrderEvent } from "../src/events.ts";
import { getOrderNotifications } from "../src/notifications.ts";

const events = deduplicateEvents(readEvents());

function notifiedIds(arrivals: OrderEvent[]) {
  return getOrderNotifications(arrivals).immediate.map(({ event }) => event.event_id);
}

test("announces order and item updates in arrival order", () => {
  expect(notifiedIds(events)).toEqual([
    "evt_0112", // 2001 received
    "evt_0125", // 2001 ready
    "evt_0005", // 1042 Wedding tape under repair
    "evt_0013", // 1043 received
    "evt_0126", // 2001 shipped
    "evt_0009", // 1042 Wedding tape digitized
    "evt_0011", // 1042 ready
    "evt_0111", // 1043 tape cannot be played
    "evt_0012", // 1042 shipped
  ]);
});

test("matches each immediate message to the milestone the family reached", () => {
  const order = events.filter(event => event.order_id === "ord_2001");
  const messages = getOrderNotifications(order).immediate.map(update => update.message);

  expect(messages).toEqual([
    expect.stringMatching(/received your box/i),
    expect.stringMatching(/ready to view/i),
    expect.stringMatching(/on their way home/i),
  ]);
});

test("never sends a stale receipt after the order is ready", () => {
  const arrivals = events.filter(event => event.order_id === "ord_1042");

  expect(notifiedIds(arrivals)).toEqual(["evt_0005", "evt_0009", "evt_0011", "evt_0012"]);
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

const [repair, mold] = events.filter(event => event.type === "item_needs_attention");
const digitizations = events.filter(event => event.type === "item_digitized");
const wedding = digitizations.find(event => event.event_id === "evt_0009")!;

test("reports a current item problem immediately without waiting for another event", () => {
  const [alert] = getOrderNotifications([repair]).immediate;

  expect(alert.event.event_id).toBe("evt_0005");
  expect(alert.message).toContain("Wedding");
  expect(alert.message).toMatch(/repair/i);
  expect(alert.message).not.toContain(repair.data.reason);
});

test("explains an unplayable VHS without inventing a label or promising a repair", () => {
  const [alert] = getOrderNotifications([mold]).immediate;

  expect(alert.message).toMatch(/VHS/);
  expect(alert.message).toMatch(/mold/i);
  expect(alert.message).toMatch(/play/i);
  expect(alert.message).not.toMatch(/repair|itm_88|cannot_play_mold|“”/i);
});

test("reports an open problem and its recovery once despite retries with new IDs", () => {
  const arrivals = [
    repair,
    { ...repair, event_id: "retry_problem", occurred_at: "2026-12-03T06:00:00Z" },
    wedding,
    { ...wedding, event_id: "retry_success" },
  ];

  expect(notifiedIds(arrivals)).toEqual(["evt_0005", "evt_0009"]);
});

test("only the same item in the same order can resolve the problem", () => {
  const otherOrder = { ...wedding, event_id: "other_order", order_id: "ord_1043" };
  const otherItem = { ...wedding, event_id: "other_item", data: { ...wedding.data, item_id: "itm_4" } };

  expect(notifiedIds([repair, otherOrder, otherItem, wedding])).toEqual(["evt_0005", "evt_0009"]);
});

test("ignores an old problem delivered after a newer successful digitization", () => {
  expect(notifiedIds([wedding, repair])).toEqual([]);
});

test("an older success cannot resolve a newer problem", () => {
  const earlierSuccess = { ...wedding, event_id: "earlier", occurred_at: "2026-12-02T12:00:00Z" };

  expect(notifiedIds([repair, earlierSuccess, wedding])).toEqual(["evt_0005", "evt_0009"]);
  expect(notifiedIds([earlierSuccess, repair, wedding])).toEqual(["evt_0005", "evt_0009"]);
});

test("immediately combines recovery and completion when the final tape succeeds", () => {
  const throughRecovery = readEvents().slice(0, 27);
  const update = getOrderNotifications(deduplicateEvents(throughRecovery)).immediate.at(-1)!;

  expect(update.event.event_id).toBe("evt_0009");
  expect(update.message).toContain("Wedding");
  expect(update.message).toMatch(/digitiz/i);
  expect(update.message).toMatch(/all 6 items/i);
  expect(update.message).not.toMatch(/ready to view/i);
});

test("recovery alone never implies the whole order is complete", () => {
  const updates = getOrderNotifications([repair, wedding]).immediate;

  expect(updates[1].message).toContain("Wedding");
  expect(updates[1].message).not.toMatch(/all|complet|ready/i);
});

const twoItems: OrderEvent = {
  event_id: "inventory",
  order_id: "ord_1042",
  customer_id: "cus_77",
  type: "items_counted",
  occurred_at: "2026-12-01T18:40:05Z",
  data: { counts: { VHS: 2 } },
};
const ready = events.find(event => event.event_id === "evt_0011")!;
const otherTape = digitizations.find(event => event.event_id === "evt_0003")!;

test("a later item in the feed cannot make an earlier recovery announce completion", () => {
  const updates = getOrderNotifications([twoItems, repair, wedding, otherTape]).immediate;

  expect(updates.map(({ event }) => event.event_id)).toEqual(["evt_0005", "evt_0009"]);
  expect(updates[1].message).not.toMatch(/all 2|complet/i);
});

test("recovering one tape cannot complete the order while another tape has a problem", () => {
  const otherIssue = { ...repair, event_id: "other_issue", data: mold.data };
  const updates = getOrderNotifications([twoItems, repair, otherIssue, wedding]).immediate;

  expect(updates.map(({ event }) => event.event_id)).toEqual(["evt_0005", "other_issue", "evt_0009"]);
  expect(updates[2].message).toContain("Wedding");
  expect(updates[2].message).not.toMatch(/all 2|complet/i);
});

test("the ready message explains playback trouble without claiming a final count", () => {
  const issue = { ...repair, data: mold.data };
  const updates = getOrderNotifications([twoItems, otherTape, issue, ready]).immediate;

  expect(updates.at(-1)?.message).toMatch(/ready to view/i);
  expect(updates.at(-1)?.message).not.toMatch(/\d+ of \d+/i);
  expect(updates.at(-1)?.message).toMatch(/mold/i);
});

test("a delayed success avoids a zero count at readiness and a stale completion afterward", () => {
  const oneItem = { ...twoItems, data: { counts: { VHS: 1 } } };
  const issue = { ...repair, data: { ...repair.data, reason: mold.data.reason } };

  const updates = getOrderNotifications([oneItem, issue, ready, wedding]).immediate;

  expect(updates[1].message).toMatch(/ready to view/i);
  expect(updates[1].message).toMatch(/mold/i);
  expect(updates[1].message).not.toMatch(/0 of 1/i);
  expect(updates[2].message).toContain("Wedding");
  expect(updates[2].message).not.toMatch(/complet|all \d+ items/i);
});

test("blank labels on a retry and recovery preserve the original tape name", () => {
  const retry = {
    ...repair,
    event_id: "retry_without_label",
    occurred_at: "2026-12-03T06:00:00Z",
    data: { ...repair.data, label: "" },
  };
  const recovery = { ...wedding, data: { ...wedding.data, label: "" } };

  const updates = getOrderNotifications([repair, retry, ready, recovery]).immediate;

  expect(updates.map(({ event }) => event.event_id)).toEqual(["evt_0005", "evt_0011", "evt_0009"]);
  expect(updates[1].message).toContain("Wedding");
  expect(updates[2].message).toContain("Wedding");
  expect(retry.data.label).toBe("");
  expect(recovery.data.label).toBe("");
});

test("the ready message leaves out a resolved issue", () => {
  const updates = getOrderNotifications([twoItems, otherTape, repair, wedding, ready]).immediate;

  expect(updates.at(-1)?.message).toMatch(/ready to view/i);
  expect(updates.at(-1)?.message).not.toMatch(/repair|break|Wedding/i);
});

test("a late repair report explains the issue once without reopening the ready order", () => {
  const retry = { ...repair, event_id: "another_report" };
  const readyAgain = { ...ready, event_id: "another_ready" };
  const updates = getOrderNotifications([ready, repair, retry, wedding, readyAgain]).immediate;

  expect(updates.map(({ event }) => event.event_id)).toEqual(["evt_0011", "evt_0005", "evt_0009"]);
  expect(updates[1].message).toContain("began a repair");
  expect(updates[1].message).not.toContain("working on");
  expect(updates[2].message).toContain("Wedding");
});

test("explains an unreported playback failure after readiness unless the tape succeeded", () => {
  const issue = { ...repair, data: { ...repair.data, reason: "cannot_play_mold" } };

  expect(notifiedIds([ready, issue])).toEqual(["evt_0011", "evt_0005"]);
  expect(notifiedIds([wedding, ready, issue])).toEqual(["evt_0011"]);
});

test("a missing item outcome prevents a final count in the ready message", () => {
  const issue = { ...repair, data: mold.data };
  const updates = getOrderNotifications([twoItems, issue, ready]).immediate;

  expect(updates.at(-1)?.message).toMatch(/mold/i);
  expect(updates.at(-1)?.message).not.toMatch(/of 2/);
});

test("suppresses a late box receipt after an item problem even without an inventory count", () => {
  const receipt = events.find(event => event.event_id === "evt_0001")!;

  expect(notifiedIds([repair, receipt, wedding, ready])).toEqual(["evt_0005", "evt_0009", "evt_0011"]);
});

test("reports both tape recoveries but announces order completion only once", () => {
  const secondRepair = {
    ...repair,
    event_id: "second_repair",
    occurred_at: "2026-12-03T21:00:00Z",
    data: { ...otherTape.data, reason: repair.data.reason },
  };
  const secondRecovery = {
    ...otherTape,
    event_id: "second_recovery",
    occurred_at: "2026-12-03T22:00:00Z",
  };

  const updates = getOrderNotifications([twoItems, otherTape, repair, wedding, secondRepair, secondRecovery]).immediate;
  const recoveries = updates.filter(update => update.event.type === "item_digitized");

  expect(recoveries.map(update => update.event.event_id)).toEqual(["evt_0009", "second_recovery"]);
  expect(recoveries[0].message).toContain("all 2 items");
  expect(recoveries[1].message).toContain("Christmas 1994");
  expect(recoveries[1].message).not.toMatch(/complet|all 2/i);
});
