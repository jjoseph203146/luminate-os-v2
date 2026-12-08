# 20 — Outreach dashboard

**Status:** built, not applied · **Date:** 2026-12-08

Owner-only page at `/outreach`. It reports activity, rates, the funnel, contracted revenue, and follow-ups. Deal value is never shown as revenue. The page does not select emails, phones, or notes.

## Navigation

One new sidebar item, Outreach, in the Operations group. The phone bottom nav stays at five destinations. Phones reach the page from Dashboard, Growth, and the account menu.

Sub-tabs are links, using the client-workspace underline: Overview, Cold Outreach, Warm Outreach, Marketing, Pipeline & Follow-ups. `?tab=` `?range=7d|4w|12w|all` `?grain=day|week` `?cohort=period|all`.

## What is counted

Touches are outbound `lead_activities` with a channel, ignoring voided rows, notes, and stage changes. Tallies are added on top. A tally is only for touches that were not logged on a lead; the page says so. Posts and the minute block are not touchpoints.

A rate with a zero denominator is an em dash, not 0%. A denominator under 20 is marked a small sample. Times use the business time zone. The week starts Sunday. Saturday never counts as a miss and never breaks a streak.

A day hits the minimum with at least one warm message and either 3 calls or 5 DMs. Follow-ups use `follow_up_date`, `next_step_on`, and a +2 / +5 / +10 business-day cadence after an unanswered outbound touch. Lost, Won, and `do_not_contact` leads are left out. Names are not hard-coded.

Closed amount is contracted value. Paid so far is paid `revenue_events` for the linked clients. New MRR from wins is planned until billing starts. The care goal is `MONTHLY_GOAL_CENTS` ($1,000), the same constant the Money page uses.

## Logging

The quick-log sheet writes through this domain. Undo sets `lead_activities.voided_at` and leaves the row. The bot writes the same way with `activity.create` and `tally.add` (`outreach.write`). A bot cannot mark Won, set `won_at`, or create a lead from `activity.create`.

## Migrations

`0012_outreach_metrics.sql` is additive. `0013_care_plan_price_fix.sql` sets the Professional catalog price from 4900 to 5000 cents only while it is still 4900. Neither changes `care_agreements`, Stripe, or a client's billed amount. The owner applies them, staging first. This change does not run them.

## Theme

Page chrome uses the existing tokens. Charts use `--chart-1` through `--chart-6`, `--chart-neutral`, and `--chart-grid` only.
