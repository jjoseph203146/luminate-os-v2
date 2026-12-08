-- 0013_care_plan_price_fix.sql
-- Catalog only: the Professional care plan default moves from $49 to $50.
--
-- NOT APPLIED. Staging first, then production only with the owner's approval
-- for this migration. Do not run this against production as part of development
-- or CI.
--
-- DATA ONLY. No schema change. Does not update care_agreements, Stripe,
-- or any client's billed amount. Legacy $25 rows are not touched.
-- The "still 4900" guard means a re-run, or a later manual edit, is not overwritten.
-- Safe to run twice.
--
-- ROLLBACK (only if Professional should go back to the old catalog default,
-- and nobody has since set it to something else):
--   update public.care_plan_templates
--     set monthly_price_cents = 4900
--     where code = 'professional' and monthly_price_cents = 5000;

update public.care_plan_templates
  set monthly_price_cents = 5000
  where code = 'professional'
    and monthly_price_cents = 4900;
