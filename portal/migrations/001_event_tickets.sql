-- =============================================
-- EVENT TICKETS TABLE — QR Code Check-in System
-- Run this in Supabase SQL Editor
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

-- Users can view their own tickets
CREATE POLICY "Users can view own tickets"
ON event_tickets FOR SELECT
USING (auth.uid() = user_id);

-- Organizers can view tickets for their events
CREATE POLICY "Organizers can view event tickets"
ON event_tickets FOR SELECT
USING (
    event_id IN (
        SELECT id FROM events
        WHERE organizer_id IN (
            SELECT id FROM organizations WHERE email = auth.jwt()->>'email'
        )
    )
);

-- Organizers can update tickets (check-in)
CREATE POLICY "Organizers can check in tickets"
ON event_tickets FOR UPDATE
USING (
    event_id IN (
        SELECT id FROM events
        WHERE organizer_id IN (
            SELECT id FROM organizations WHERE email = auth.jwt()->>'email'
        )
    )
);

-- Authenticated users can create tickets (when joining events)
CREATE POLICY "Users can create own tickets"
ON event_tickets FOR INSERT
WITH CHECK (auth.uid() = user_id);

-- Organizers can create tickets for their event attendees
CREATE POLICY "Organizers can create tickets for their events"
ON event_tickets FOR INSERT
WITH CHECK (
    event_id IN (
        SELECT id FROM events
        WHERE organizer_id IN (
            SELECT id FROM organizations WHERE email = auth.jwt()->>'email'
        )
    )
);

CREATE INDEX IF NOT EXISTS idx_event_tickets_event ON event_tickets(event_id);
CREATE INDEX IF NOT EXISTS idx_event_tickets_user ON event_tickets(user_id);
CREATE INDEX IF NOT EXISTS idx_event_tickets_qr ON event_tickets(qr_code_data);
