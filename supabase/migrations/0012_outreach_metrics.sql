-- 0012_outreach_metrics.sql
-- Outreach metrics: lead milestones, a per-touch log, and daily tallies
-- (docs/architecture/20-outreach-dashboard.md).
--
-- NOT APPLIED. Staging first, then production only with the owner's approval
-- for this migration. Do not run this against production as part of development
-- or CI.
--
-- ADDITIVE. leads_status_check is left exactly as it is. No existing column is
-- dropped, retyped, or given a new NOT NULL that would reject old rows.
-- do_not_contact defaults to false, so existing leads stay eligible for
-- follow-up until someone marks them. Safe to run twice.
--
-- ROLLBACK (only before any outreach history must be kept):
--   drop table if exists public.outreach_tallies;
--   alter table public.lead_activities drop constraint if exists lead_activities_channel_check;
--   alter table public.lead_activities drop constraint if exists lead_activities_outcome_check;
--   alter table public.lead_activities drop constraint if exists lead_activities_duration_check;
--   alter table public.lead_activities drop column if exists channel;
--   alter table public.lead_activities drop column if exists outcome;
--   alter table public.lead_activities drop column if exists duration_minutes;
--   alter table public.lead_activities drop column if exists is_follow_up;
--   alter table public.lead_activities drop column if exists is_referral_ask;
--   alter table public.lead_activities drop column if exists voided_at;
--   alter table public.lead_activities drop constraint if exists lead_activities_kind_check;
--   alter table public.lead_activities add constraint lead_activities_kind_check
--     check (kind in ('email', 'call', 'meeting', 'note', 'outreach', 'stage'));
--   revoke update on table public.lead_activities from authenticated, service_role;
--   alter table public.leads drop constraint if exists leads_industry_check;
--   alter table public.leads drop constraint if exists leads_outreach_channel_check;
--   alter table public.leads drop constraint if exists leads_interest_level_check;
--   alter table public.leads drop constraint if exists leads_closed_amount_check;
--   alter table public.leads drop constraint if exists leads_monthly_plan_cents_check;
--   alter table public.leads drop column if exists industry;
--   alter table public.leads drop column if exists outreach_channel;
--   alter table public.leads drop column if exists first_contacted_at;
--   alter table public.leads drop column if exists decision_maker_reached;
--   alter table public.leads drop column if exists interest_level;
--   alter table public.leads drop column if exists conversation_at;
--   alter table public.leads drop column if exists interested_at;
--   alter table public.leads drop column if exists meeting_booked_at;
--   alter table public.leads drop column if exists meeting_held_at;
--   alter table public.leads drop column if exists proposal_sent_at;
--   alter table public.leads drop column if exists won_at;
--   alter table public.leads drop column if exists closed_amount;
--   alter table public.leads drop column if exists monthly_plan_cents;
--   alter table public.leads drop column if exists do_not_contact;
-- Do not drop or edit leads_status_check. The old app still needs it.

-- ---------------------------------------------------------------------------
-- Pipeline facts on leads. Status stays the stage the old app understands.
-- estimated_value stays the proposal amount. source stays the lead source.
-- ---------------------------------------------------------------------------
alter table public.leads add column if not exists industry text;
alter table public.leads add column if not exists outreach_channel text;
alter table public.leads add column if not exists first_contacted_at timestamptz;
alter table public.leads add column if not exists decision_maker_reached boolean;
alter table public.leads add column if not exists interest_level text;
alter table public.leads add column if not exists conversation_at timestamptz;
alter table public.leads add column if not exists interested_at timestamptz;
alter table public.leads add column if not exists meeting_booked_at timestamptz;
alter table public.leads add column if not exists meeting_held_at timestamptz;
alter table public.leads add column if not exists proposal_sent_at timestamptz;
alter table public.leads add column if not exists won_at timestamptz;
alter table public.leads add column if not exists closed_amount numeric(10,2);
alter table public.leads add column if not exists monthly_plan_cents integer;
alter table public.leads add column if not exists do_not_contact boolean not null default false;

alter table public.leads drop constraint if exists leads_industry_check;
alter table public.leads add constraint leads_industry_check
  check (industry is null or char_length(industry) between 1 and 80);

alter table public.leads drop constraint if exists leads_outreach_channel_check;
alter table public.leads add constraint leads_outreach_channel_check
  check (outreach_channel is null or outreach_channel in (
    'cold_call', 'instagram_dm', 'facebook_dm', 'warm_network', 'referral', 'inbound_post', 'email', 'walk_in'
  ));

alter table public.leads drop constraint if exists leads_interest_level_check;
alter table public.leads add constraint leads_interest_level_check
  check (interest_level is null or interest_level in ('high', 'medium', 'low'));

alter table public.leads drop constraint if exists leads_closed_amount_check;
alter table public.leads add constraint leads_closed_amount_check
  check (closed_amount is null or closed_amount >= 0);

alter table public.leads drop constraint if exists leads_monthly_plan_cents_check;
alter table public.leads add constraint leads_monthly_plan_cents_check
  check (monthly_plan_cents is null or monthly_plan_cents >= 0);

comment on column public.leads.industry is
  'Industry label from the prospect tracker. Free text, at most 80 characters.';
comment on column public.leads.outreach_channel is
  'First channel that produced the lead. Separate from source, which is where the lead was found.';
comment on column public.leads.first_contacted_at is
  'Earliest outbound touch. The service keeps the earliest value.';
comment on column public.leads.decision_maker_reached is
  'True once an owner or decision-maker spoke or replied. The service sets it from touch outcomes.';
comment on column public.leads.interest_level is
  'high, medium, or low. Null when not recorded.';
comment on column public.leads.conversation_at is
  'Earliest real two-way conversation. The service sets it once.';
comment on column public.leads.interested_at is
  'Earliest interested outcome. The service sets it once.';
comment on column public.leads.meeting_booked_at is
  'Earliest meeting booked. The service sets it once.';
comment on column public.leads.meeting_held_at is
  'When a meeting was held. Set by the owner; a touch outcome does not set it.';
comment on column public.leads.proposal_sent_at is
  'When the lead first reached Proposal sent. The service sets it once.';
comment on column public.leads.won_at is
  'When the owner marked the lead Won. A bot cannot set this.';
comment on column public.leads.closed_amount is
  'Contracted project value when Won, in dollars. Not revenue. Paid revenue stays on revenue_events.';
comment on column public.leads.monthly_plan_cents is
  'Care plan sold with the win, in cents. Planned, until billing starts. Catalog prices are 3500, 5000, 9900; 2500 is the legacy plan.';
comment on column public.leads.do_not_contact is
  'When true, the lead is left out of outreach follow-up reminders. Lost and Won are excluded too. Names are not hard-coded.';

create index if not exists leads_outreach_channel_idx on public.leads (outreach_channel);
create index if not exists leads_first_contacted_at_idx on public.leads (first_contacted_at);
create index if not exists leads_won_at_idx on public.leads (won_at);
create index if not exists leads_do_not_contact_idx on public.leads (do_not_contact) where do_not_contact;

-- ---------------------------------------------------------------------------
-- Touch log. kind gains dm and message (a superset of the 0011 list).
-- voided_at is the only column an update may set: a mis-tap is undone, the row stays.
-- ---------------------------------------------------------------------------
alter table public.lead_activities add column if not exists channel text;
alter table public.lead_activities add column if not exists outcome text;
alter table public.lead_activities add column if not exists duration_minutes smallint;
alter table public.lead_activities add column if not exists is_follow_up boolean not null default false;
alter table public.lead_activities add column if not exists is_referral_ask boolean not null default false;
alter table public.lead_activities add column if not exists voided_at timestamptz;

alter table public.lead_activities drop constraint if exists lead_activities_kind_check;
alter table public.lead_activities add constraint lead_activities_kind_check
  check (kind in ('email', 'call', 'meeting', 'note', 'outreach', 'stage', 'dm', 'message'));

alter table public.lead_activities drop constraint if exists lead_activities_channel_check;
alter table public.lead_activities add constraint lead_activities_channel_check
  check (channel is null or channel in (
    'cold_call', 'instagram_dm', 'facebook_dm', 'warm_network', 'referral', 'inbound_post', 'email', 'walk_in'
  ));

alter table public.lead_activities drop constraint if exists lead_activities_outcome_check;
alter table public.lead_activities add constraint lead_activities_outcome_check
  check (outcome is null or outcome in (
    'no_answer', 'no_reply', 'voicemail', 'gatekeeper', 'reached', 'replied',
    'conversation', 'not_interested', 'interested', 'meeting_booked'
  ));

alter table public.lead_activities drop constraint if exists lead_activities_duration_check;
alter table public.lead_activities add constraint lead_activities_duration_check
  check (duration_minutes is null or duration_minutes between 0 and 480);

comment on column public.lead_activities.channel is
  'Channel of this touch. Same list as leads.outreach_channel.';
comment on column public.lead_activities.outcome is
  'Furthest step this touch reached. One value. Rates are derived from it.';
comment on column public.lead_activities.duration_minutes is
  'Minutes spent, 0 to 480. Null when not recorded.';
comment on column public.lead_activities.is_follow_up is
  'True when this touch is a follow-up, not the first contact.';
comment on column public.lead_activities.is_referral_ask is
  'True when this touch asked for a referral.';
comment on column public.lead_activities.voided_at is
  'Set when the owner undoes a mis-tap. The row stays. Metrics ignore it. No other column may be updated.';

-- Keep select and insert. Add update of voided_at only.
revoke all on table public.lead_activities from public, anon, authenticated, service_role;
grant select, insert on table public.lead_activities to authenticated;
grant select, insert on table public.lead_activities to service_role;
grant update (voided_at) on table public.lead_activities to authenticated;
grant update (voided_at) on table public.lead_activities to service_role;

drop policy if exists owner_update_void on public.lead_activities;
create policy owner_update_void on public.lead_activities
  as permissive for update to authenticated
  using (user_role() = 'admin')
  with check (user_role() = 'admin');

-- ---------------------------------------------------------------------------
-- Daily tallies for touches that were not logged on a lead, plus posts and
-- the day's outreach-minute block (channel = block).
-- A tally is added to, not replaced. The service does the addition.
-- ---------------------------------------------------------------------------
create table if not exists public.outreach_tallies (
  id uuid primary key default gen_random_uuid(),
  day date not null,
  channel text not null,
  attempts integer not null default 0,
  responses integer not null default 0,
  conversations integer not null default 0,
  positives integer not null default 0,
  follow_ups integer not null default 0,
  referral_asks integer not null default 0,
  posts integer not null default 0,
  prospects_researched integer not null default 0,
  minutes integer not null default 0,
  note text,
  actor_type text,
  actor_name text,
  created_at timestamptz not null default now(),
  constraint outreach_tallies_channel_check check (channel in (
    'cold_call', 'instagram_dm', 'facebook_dm', 'warm_network', 'referral', 'inbound_post', 'email', 'walk_in',
    'facebook_post', 'instagram_post', 'block'
  )),
  constraint outreach_tallies_attempts_check check (attempts >= 0),
  constraint outreach_tallies_responses_check check (responses >= 0),
  constraint outreach_tallies_conversations_check check (conversations >= 0),
  constraint outreach_tallies_positives_check check (positives >= 0),
  constraint outreach_tallies_follow_ups_check check (follow_ups >= 0),
  constraint outreach_tallies_referral_asks_check check (referral_asks >= 0),
  constraint outreach_tallies_posts_check check (posts >= 0),
  constraint outreach_tallies_prospects_check check (prospects_researched >= 0),
  constraint outreach_tallies_minutes_check check (minutes >= 0 and minutes <= 1440),
  constraint outreach_tallies_note_check check (note is null or char_length(note) <= 300),
  constraint outreach_tallies_actor_type_check check (actor_type is null or actor_type in ('owner', 'contractor', 'client', 'system', 'integration', 'ai', 'bot')),
  constraint outreach_tallies_actor_name_check check (actor_name is null or (char_length(actor_name) between 1 and 40 and actor_name ~ '^[a-z0-9][a-z0-9-]*$'))
);

create unique index if not exists outreach_tallies_day_channel_key on public.outreach_tallies (day, channel);

comment on table public.outreach_tallies is
  'Daily counts for outreach that was not logged on a lead. channel block is the day''s total outreach minutes. Posts use facebook_post or instagram_post. Added to, never replaced, by the service.';

alter table public.outreach_tallies enable row level security;

drop policy if exists owner_select on public.outreach_tallies;
create policy owner_select on public.outreach_tallies
  as permissive for select to authenticated
  using (user_role() = 'admin');

drop policy if exists owner_insert on public.outreach_tallies;
create policy owner_insert on public.outreach_tallies
  as permissive for insert to authenticated
  with check (user_role() = 'admin');

drop policy if exists owner_update on public.outreach_tallies;
create policy owner_update on public.outreach_tallies
  as permissive for update to authenticated
  using (user_role() = 'admin')
  with check (user_role() = 'admin');

revoke all on table public.outreach_tallies from public, anon, authenticated, service_role;
grant select, insert, update on table public.outreach_tallies to authenticated;
grant select, insert, update on table public.outreach_tallies to service_role;

notify pgrst, 'reload schema';
