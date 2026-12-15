// Device alerts and alert preferences (001/FR-025, FR-047; 002/FR-011; decision 0019 gap 12;
// XNU-62). Three tables, all inside the group's row-level security:
//
// - alert_preferences: one row per account (001 "Alert preference": account, device on, time
//   window, lead time). Alerts start off; the account turns them on and sets the window.
// - device_registrations: one row per device push subscription (decision 0019: account, push
//   address, platform, created, last seen, invalid at). When the push service refuses a send
//   the row is marked invalid; the device-alerts job deletes it 30 days later (002/FR-011).
// - device_alert_sends: one row per dose and account already alerted, so a repeated job call
//   never sends the same reminder twice.
//
// The customer role reads and writes its own group's rows; the app_job role reads the
// preferences and the pending doses, sends, marks invalids, and sweeps, always through
// policies of its own — never through the customer policy. The groups policy for the job is
// what lets the tick read the group's time zone (the schedule lives in it, 001/T-112).

const statements = [
  `CREATE TABLE alert_preferences (
     account_id uuid PRIMARY KEY REFERENCES accounts (id) ON DELETE CASCADE,
     group_id uuid NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
     enabled boolean NOT NULL DEFAULT false,
     window_start text NOT NULL DEFAULT '08:00'
       CHECK (window_start ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
     window_end text NOT NULL DEFAULT '22:00'
       CHECK (window_end ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
     lead_minutes integer NOT NULL DEFAULT 15 CHECK (lead_minutes BETWEEN 1 AND 240),
     updated_at timestamptz NOT NULL DEFAULT now()
   )`,
  `CREATE TABLE device_registrations (
     id uuid PRIMARY KEY,
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     group_id uuid NOT NULL REFERENCES groups (id) ON DELETE CASCADE,
     endpoint text NOT NULL,
     keys jsonb NOT NULL,
     platform text NOT NULL DEFAULT 'web' CHECK (platform IN ('web', 'fcm', 'apns')),
     created_at timestamptz NOT NULL DEFAULT now(),
     last_seen_at timestamptz NOT NULL DEFAULT now(),
     invalid_at timestamptz,
     UNIQUE (account_id, endpoint)
   )`,
  `CREATE TABLE device_alert_sends (
     dose_id uuid NOT NULL REFERENCES scheduled_doses (id) ON DELETE CASCADE,
     account_id uuid NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
     group_id uuid NOT NULL,
     sent_at timestamptz NOT NULL DEFAULT now(),
     PRIMARY KEY (dose_id, account_id)
   )`,
  'GRANT SELECT, INSERT, UPDATE, DELETE ON alert_preferences TO app_customer',
  'GRANT SELECT, INSERT, UPDATE, DELETE ON device_registrations TO app_customer',
  'GRANT SELECT ON alert_preferences TO app_job',
  'GRANT SELECT, UPDATE, DELETE ON device_registrations TO app_job',
  'GRANT SELECT, INSERT ON device_alert_sends TO app_job',
  'GRANT SELECT ON scheduled_doses TO app_job',
  'GRANT SELECT ON groups TO app_job',
  'ALTER TABLE alert_preferences ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE alert_preferences FORCE ROW LEVEL SECURITY',
  `CREATE POLICY alert_preferences_group ON alert_preferences TO app_customer
     USING (group_id = NULLIF(current_setting('app.group_id', true), '')::uuid)
     WITH CHECK (group_id = NULLIF(current_setting('app.group_id', true), '')::uuid)`,
  'CREATE POLICY alert_preferences_job ON alert_preferences FOR SELECT TO app_job USING (enabled)',
  'ALTER TABLE device_registrations ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE device_registrations FORCE ROW LEVEL SECURITY',
  `CREATE POLICY device_registrations_group ON device_registrations TO app_customer
     USING (group_id = NULLIF(current_setting('app.group_id', true), '')::uuid)
     WITH CHECK (group_id = NULLIF(current_setting('app.group_id', true), '')::uuid)`,
  'CREATE POLICY device_registrations_job_read ON device_registrations FOR SELECT TO app_job USING (true)',
  'CREATE POLICY device_registrations_job_update ON device_registrations FOR UPDATE TO app_job USING (true)',
  // The 30-day rule lives in the store's WHERE (decision 0019); the policy trusts the job role.
  'CREATE POLICY device_registrations_job_sweep ON device_registrations FOR DELETE TO app_job USING (true)',
  'ALTER TABLE device_alert_sends ENABLE ROW LEVEL SECURITY',
  'ALTER TABLE device_alert_sends FORCE ROW LEVEL SECURITY',
  'CREATE POLICY device_alert_sends_job ON device_alert_sends FOR SELECT TO app_job USING (true)',
  'CREATE POLICY device_alert_sends_job_write ON device_alert_sends FOR INSERT TO app_job WITH CHECK (true)',
  `CREATE POLICY scheduled_doses_job_alerts ON scheduled_doses FOR SELECT TO app_job
     USING (state = 'pending')`,
  'CREATE POLICY groups_job_zone ON groups FOR SELECT TO app_job USING (true)',
];

const undo = [
  'DROP POLICY IF EXISTS groups_job_zone ON groups',
  'DROP POLICY IF EXISTS scheduled_doses_job_alerts ON scheduled_doses',
  'DROP TABLE IF EXISTS device_alert_sends',
  'DROP TABLE IF EXISTS device_registrations',
  'DROP TABLE IF EXISTS alert_preferences',
  // The grants on shared tables must go too, or the role drop in the training migration's
  // undo fails with 2BP01 (dependent objects).
  'REVOKE SELECT ON scheduled_doses FROM app_job',
  'REVOKE SELECT ON groups FROM app_job',
];

module.exports = {
  async up({ context }) {
    for (const statement of statements) {
      await context.sequelize.query(statement);
    }
  },

  async down({ context }) {
    for (const statement of undo) {
      await context.sequelize.query(statement);
    }
  },
};
