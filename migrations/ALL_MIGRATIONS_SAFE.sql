-- =============================================
-- SORT ORGANIZER PORTAL — SAFE RE-RUNNABLE MIGRATIONS
-- Skips policies/tables that already exist
-- =============================================

-- =============================================
-- 001: EVENT TICKETS (table likely already created)
-- =============================================
CREATE TABLE IF NOT EXISTS event_tickets (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    qr_code_data TEXT NOT NULL UNIQUE,
    checked_in BOOLEAN DEFAULT FALSE,
    checked_in_at TIMESTAMP WITH TIME ZONE,
    checked_in_by UUID REFERENCES auth.users(id),
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    UNIQUE(event_id, user_id)
);

ALTER TABLE event_tickets ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='event_tickets' AND policyname='Users can view own tickets') THEN
    CREATE POLICY "Users can view own tickets" ON event_tickets FOR SELECT USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='event_tickets' AND policyname='Organizers can view event tickets') THEN
    CREATE POLICY "Organizers can view event tickets" ON event_tickets FOR SELECT USING (
      event_id IN (SELECT id FROM events WHERE organizer_id IN (SELECT id FROM organizations WHERE email = auth.jwt()->>'email'))
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='event_tickets' AND policyname='Organizers can check in tickets') THEN
    CREATE POLICY "Organizers can check in tickets" ON event_tickets FOR UPDATE USING (
      event_id IN (SELECT id FROM events WHERE organizer_id IN (SELECT id FROM organizations WHERE email = auth.jwt()->>'email'))
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='event_tickets' AND policyname='Users can create own tickets') THEN
    CREATE POLICY "Users can create own tickets" ON event_tickets FOR INSERT WITH CHECK (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='event_tickets' AND policyname='Organizers can create tickets for their events') THEN
    CREATE POLICY "Organizers can create tickets for their events" ON event_tickets FOR INSERT WITH CHECK (
      event_id IN (SELECT id FROM events WHERE organizer_id IN (SELECT id FROM organizations WHERE email = auth.jwt()->>'email'))
    );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_event_tickets_event ON event_tickets(event_id);
CREATE INDEX IF NOT EXISTS idx_event_tickets_user ON event_tickets(user_id);
CREATE INDEX IF NOT EXISTS idx_event_tickets_qr ON event_tickets(qr_code_data);


-- =============================================
-- 002: PAYMENTS TABLE
-- =============================================
CREATE TABLE IF NOT EXISTS payments (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    event_id UUID NOT NULL REFERENCES events(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
    amount DECIMAL(10,2) NOT NULL,
    currency TEXT DEFAULT 'usd',
    stripe_payment_intent_id TEXT UNIQUE,
    stripe_checkout_session_id TEXT,
    status TEXT NOT NULL DEFAULT 'pending',
    refund_amount DECIMAL(10,2),
    refund_reason TEXT,
    metadata JSONB,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE payments ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='payments' AND policyname='Users can view own payments') THEN
    CREATE POLICY "Users can view own payments" ON payments FOR SELECT USING (auth.uid() = user_id);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='payments' AND policyname='Organizers can view org payments') THEN
    CREATE POLICY "Organizers can view org payments" ON payments FOR SELECT USING (
      organization_id IN (SELECT id FROM organizations WHERE email = auth.jwt()->>'email')
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='payments' AND policyname='Service role manages payments') THEN
    CREATE POLICY "Service role manages payments" ON payments FOR ALL USING (auth.role() = 'service_role');
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_payments_event ON payments(event_id);
CREATE INDEX IF NOT EXISTS idx_payments_user ON payments(user_id);
CREATE INDEX IF NOT EXISTS idx_payments_org ON payments(organization_id);
CREATE INDEX IF NOT EXISTS idx_payments_stripe ON payments(stripe_payment_intent_id);
CREATE INDEX IF NOT EXISTS idx_payments_status ON payments(status);


-- =============================================
-- 003: CHAT MODERATION
-- =============================================
CREATE TABLE IF NOT EXISTS moderation_actions (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    chat_room_id UUID NOT NULL REFERENCES chat_rooms(id) ON DELETE CASCADE,
    message_id UUID REFERENCES chat_messages(id) ON DELETE SET NULL,
    moderator_org_id UUID NOT NULL REFERENCES organizations(id),
    action_type TEXT NOT NULL,
    reason TEXT,
    target_user_id UUID REFERENCES auth.users(id),
    original_content TEXT,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE moderation_actions ENABLE ROW LEVEL SECURITY;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='moderation_actions' AND policyname='Organizers can view own moderation actions') THEN
    CREATE POLICY "Organizers can view own moderation actions" ON moderation_actions FOR SELECT USING (
      moderator_org_id IN (SELECT id FROM organizations WHERE email = auth.jwt()->>'email')
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='moderation_actions' AND policyname='Organizers can create moderation actions') THEN
    CREATE POLICY "Organizers can create moderation actions" ON moderation_actions FOR INSERT WITH CHECK (
      moderator_org_id IN (SELECT id FROM organizations WHERE email = auth.jwt()->>'email')
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='chat_messages' AND policyname='Organizers can delete messages in their event chats') THEN
    CREATE POLICY "Organizers can delete messages in their event chats" ON chat_messages FOR DELETE USING (
      chat_room_id IN (SELECT cr.id FROM chat_rooms cr JOIN events e ON cr.event_id = e.id WHERE e.organizer_id IN (SELECT id FROM organizations WHERE email = auth.jwt()->>'email'))
    );
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename='chat_messages' AND policyname='Organizers can read messages in their event chats') THEN
    CREATE POLICY "Organizers can read messages in their event chats" ON chat_messages FOR SELECT USING (
      chat_room_id IN (SELECT cr.id FROM chat_rooms cr JOIN events e ON cr.event_id = e.id WHERE e.organizer_id IN (SELECT id FROM organizations WHERE email = auth.jwt()->>'email'))
    );
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_moderation_room ON moderation_actions(chat_room_id);
CREATE INDEX IF NOT EXISTS idx_moderation_org ON moderation_actions(moderator_org_id);


-- =============================================
-- 004: STRIPE FIELDS ON ORGANIZATIONS
-- =============================================
ALTER TABLE organizations
ADD COLUMN IF NOT EXISTS stripe_account_id TEXT,
ADD COLUMN IF NOT EXISTS stripe_onboarding_complete BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS stripe_payout_enabled BOOLEAN DEFAULT FALSE;
