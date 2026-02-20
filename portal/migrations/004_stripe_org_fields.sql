-- =============================================
-- ADD STRIPE FIELDS TO ORGANIZATIONS TABLE
-- Run this in Supabase SQL Editor
-- =============================================

ALTER TABLE organizations
ADD COLUMN IF NOT EXISTS stripe_account_id TEXT,
ADD COLUMN IF NOT EXISTS stripe_onboarding_complete BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS stripe_payout_enabled BOOLEAN DEFAULT FALSE;
