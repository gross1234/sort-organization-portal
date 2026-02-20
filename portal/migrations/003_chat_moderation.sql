-- =============================================
-- CHAT MODERATION TABLE + POLICIES
-- Run this in Supabase SQL Editor
-- =============================================

-- Moderation actions log
CREATE TABLE IF NOT EXISTS moderation_actions (
    id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
    chat_room_id UUID NOT NULL REFERENCES chat_rooms(id) ON DELETE CASCADE,
    message_id UUID REFERENCES chat_messages(id) ON DELETE SET NULL,
    moderator_org_id UUID NOT NULL REFERENCES organizations(id),
    action_type TEXT NOT NULL,
    -- action_type values: 'delete_message', 'mute_user', 'warn_user', 'flag_profanity'
    reason TEXT,
    target_user_id UUID REFERENCES auth.users(id),
    original_content TEXT,
    -- preserved for audit trail even if message is deleted
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

ALTER TABLE moderation_actions ENABLE ROW LEVEL SECURITY;

-- Organizers can view their moderation actions
CREATE POLICY "Organizers can view own moderation actions"
ON moderation_actions FOR SELECT
USING (
    moderator_org_id IN (
        SELECT id FROM organizations WHERE email = auth.jwt()->>'email'
    )
);

-- Organizers can insert moderation actions
CREATE POLICY "Organizers can create moderation actions"
ON moderation_actions FOR INSERT
WITH CHECK (
    moderator_org_id IN (
        SELECT id FROM organizations WHERE email = auth.jwt()->>'email'
    )
);

CREATE INDEX IF NOT EXISTS idx_moderation_room ON moderation_actions(chat_room_id);
CREATE INDEX IF NOT EXISTS idx_moderation_org ON moderation_actions(moderator_org_id);

-- =============================================
-- ALLOW ORGANIZERS TO DELETE MESSAGES IN THEIR EVENT CHATS
-- =============================================
CREATE POLICY "Organizers can delete messages in their event chats"
ON chat_messages FOR DELETE
USING (
    chat_room_id IN (
        SELECT cr.id FROM chat_rooms cr
        JOIN events e ON cr.event_id = e.id
        WHERE e.organizer_id IN (
            SELECT id FROM organizations WHERE email = auth.jwt()->>'email'
        )
    )
);

-- Allow organizers to read messages in their event chats (for moderation)
CREATE POLICY "Organizers can read messages in their event chats"
ON chat_messages FOR SELECT
USING (
    chat_room_id IN (
        SELECT cr.id FROM chat_rooms cr
        JOIN events e ON cr.event_id = e.id
        WHERE e.organizer_id IN (
            SELECT id FROM organizations WHERE email = auth.jwt()->>'email'
        )
    )
);
