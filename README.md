# Legacybox order updates

This TypeScript command replays [events.json](events.json) in arrival order. It prints immediate updates and writes daily digests as HTML. No email is sent.

The [one-page product brief](BRIEF.pdf) explains what I’d launch and how I’d measure whether it helps families.

## Run it locally

Tested with Node.js 22.23.4 and npm 10.9.9. Run these commands from the repository root.

```sh
npm ci
npm test
npm start
```

`npm test` runs the TypeScript compiler and 66 Vitest tests. With the supplied file, `npm start` reads **134 events**, keeps **126 unique events**, prints **9 immediate updates** and writes **7 HTML files** to `digests/`.

### Follow the “Wedding” tape

Open `digests/2026-12-02-ord_1042.html` in a browser. Five of six items have been digitized. Find these two updates for `ord_1042` in the terminal output.

- `evt_0005` alerts the family that their “Wedding” tape needs a repair.
- `evt_0009` confirms the team digitized it. Since it was the last item, the family gets both pieces of good news in one message.

> We were able to digitize your “Wedding” VHS tape. That completes all 6 items in your box.

That’s why there’s no December 3 digest for this order. The next day, `evt_0011` tells the family they can watch the recordings online.

## How the rules work

| Timing | What the family hears |
| --- | --- |
| Right away | Box receipt, new item problems, successful recoveries, library access and return shipping. |
| At most one digest per order per day | Inventory by format, the first successful digitization, 25%, 50%, 75% and completion. If an order crosses several milestones, the digest gives the latest count once. |
| No separate email | Retries, outdated updates, individual transfers between milestones, internal quality checks and pending progress once the library is ready. |

If a recovery already tells the family we’ve started digitizing, we skip a separate start-only digest. If it finishes the order, we include completion in the recovery email.

[Ingestion](src/events.ts) keeps the first delivery of each `event_id`. The [notification rules](src/notifications.ts) track each order separately, even for the same customer. Order stages only advance. For `ord_1042`, the [library-ready event](events.json#L37) arrives before the [box receipt](events.json#L42), so the receipt is suppressed. Sorting by timestamp would hide that case.

Item IDs repeat across orders. For each item in an order, the latest `occurred_at` determines its status. A late repair report can’t undo a newer success. If a tape still has an open issue when the library is ready, the message explains the problem and leaves out the final count. A delayed success could still change it.

We have UTC occurrence times and arrival order, but no arrival timestamps or customer time zones. The replay closes the current day when it sees a later UTC date, then closes the last day at the end of the file. Late events stay in the open day. In production I’d schedule digests for each family’s local evening.

## The rule I nearly chose

I considered sending an email every day the count increased. At one tape a day, a family with 100 tapes would get 100 emails. With milestones, the [same scenario](tests/digests.test.ts#L57) produces five digests, on days 1, 25, 50, 75 and 100.

That leaves long stretches of silence. I’d add a **Track my progress** link to the first digitization email. Someone waiting on a wedding tape could check its status every morning without getting an email about every other tape. There’s no tracking page in this sample, so I left the link out of the [HTML](src/render.ts).

## How I checked Codex’s work

I set the [working rules](AGENTS.md) and used Codex to implement and test the notification policy. After we added item alerts, all 30 tests passed. Codex was ready to move on.

> I'm satisfied with this increment.

I asked for another review. Here’s how Codex illustrated a sequence its code still allowed.

> We're repairing your Wedding tape.
>
> We've received your box!

If we’re repairing a tape, the family already knows we have the box. I asked for regression coverage. Codex confirmed the [late receipt test](tests/notifications.test.ts#L251) failed, then changed the code so an item problem establishes that the box arrived. The same test passed unchanged.

Later, Codex removed that [safeguard](src/notifications.ts#L88) in memory and reran all 66 tests. Only the late receipt test failed.

The [selected exchanges with Codex](AI-EXCERPTS.md) also cover how we settled on milestones and when to combine updates.

## What happens at 100× volume?

I had Codex interleave 100 copies of the feed with distinct event, order and customer IDs while preserving retries and arrival order. All 900 immediate updates and 700 HTML digests matched the original results after accounting for the new IDs.

| Local benchmark | Sample | 100× |
| --- | ---: | ---: |
| Events | 134 | 13,400 |
| Orders | 3 | 300 |
| Median run time | 161 ms | 729 ms |
| Median peak process memory | 60.4 MiB | 96.3 MiB |

Nothing failed in nine runs per size on Windows with Node.js 22.23.4. **Writing files one at a time took the longest.** In separate measurements at 100×, writing the files took 372 ms and rendering them took 107 ms. The notification rules took just 11 ms. I’d start by writing a few files in parallel and checking that all 700 still match the original output.

## Scope and limits

The benchmark adds orders over the same seven days. With a longer history, I’d watch memory use and the cost of revisiting every order each day. The current replay loads the entire file at once.

I trusted the supplied event structure and kept state in memory so I could focus on the rules. For live delivery I’d validate each event and store which messages had already gone out so a restart wouldn’t send them again.

## Time spent

I spent about 3 hours and 40 minutes on the sample, including roughly 20 minutes of planning.
