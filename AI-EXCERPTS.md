# Selected exchanges with Codex

I used Codex to write code, run tests and review changes. I chose the notification rules and decided when each change was ready to commit. These are selected exchanges from my conversations with Codex, grouped by decision. Some of my replies have been paraphrased for clarity. I’ve omitted private details and unrelated discussion.

## What 30 passing tests missed

We’d just finished the item alerts. All 30 tests passed.

> **Codex**
>
> I'm satisfied with this increment.

> **Me**
>
> Now that the increment is complete, I want you to reread our goals for this increment and esnure they were met. I want you to review against our criteria, as well as ensure we haven't introduced any regressions. Any issues you find, report back with the issue you found, and make sure we have test coverage for that issue.

On the next pass, Codex found two cases we’d missed. A family could hear that we were repairing a tape and then get the email saying their box had arrived. In another case, two separate recoveries could each announce that the whole order was complete.

> **Codex**
>
> A reported item problem should establish that the box has already been received.

> **Me**
>
> I agree, let's go ahead and make those fixes. Let's add regression tests, confirm the failure, then fix the implementation and run the tests again confirming they fixed the issue.

> **Codex**
>
> I added the two regression tests first, confirmed that both failed for the expected reasons, and then fixed the implementation without changing the tests.

A repair report now establishes that the box arrived, so a [late receipt](tests/notifications.test.ts#L251) no longer triggers an email. The [second test](tests/notifications.test.ts#L257) checks that the family hears about both recoveries but only gets one completion announcement.

## How often would I want an email?

I initially suggested an update whenever the daily count went up. Codex agreed.

> **Codex**
>
> At the end of each day, if the number of successfully digitized items has increased since the previous update, send one digest containing the new cumulative count.

> **Me**
>
> if it's 1 a day and theres 100 items, then that's 100 emails. I think ideally we'd give them a link in an email "we've begun digitizing your items! click on this link to track your progress" instead in a real application.

I chose percentage milestones for this version. In the [100-day test](tests/digests.test.ts#L57), the family gets five digests on days 1, 25, 50, 75 and 100. That leaves some long gaps. A tracking link would let someone check every morning without filling everyone else’s inbox.

## What counts as “together”?

> **Codex**
>
> When two meaningful updates happen together, communicate them together.

> **Me**
>
> how can we be so confident we're catching those situations accurately as well as when maybe a new event is added?

> **Codex**
>
> Now we're introducing delays, buffering, timing rules and exceptions. That's more complexity than I think this assessment warrants.

The file tells us which update came first, but it doesn’t say how far apart they arrived. I didn’t want to hold up good news about a repaired tape while we waited for a second event. We narrowed the rule to one event with two outcomes.

In the sample, the repaired “Wedding” tape was [the last of six items](tests/notifications.test.ts#L133). Its recovery email also confirmed completion. When [a different tape finishes one second later](tests/digests.test.ts#L188), the family still hears about the recovery immediately. Completion goes in the digest.

## How we checked the regression tests

I set this expectation in [AGENTS.md](AGENTS.md#L23).

> A test must fail if the rule is broken. When you write a test, tell me how you'd break the code to make it fail.

Codex reran the final suite with the [receipt safeguard](src/notifications.ts#L88) removed in memory. Only the late receipt test failed. With the safeguard in place, all 66 tests passed.
