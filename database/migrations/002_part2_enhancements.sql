-- Reliant AI Migration 002: Notification retries & OAuth CSRF state tracking

ALTER TABLE notifications
  ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS next_retry_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS oauth_states (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  state_hash TEXT NOT NULL UNIQUE,
  redirect_path TEXT NOT NULL DEFAULT '/app/integrations',
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_oauth_states_hash ON oauth_states(state_hash) WHERE used_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_notifications_retry ON notifications(delivery_status, next_retry_at) WHERE delivery_status = 'failed';
