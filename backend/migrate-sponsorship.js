const pool = require('./config/database');

async function migrateSponsorship() {
  await pool.query(`
    ALTER TABLE videos
      ADD COLUMN IF NOT EXISTS visibility VARCHAR(30) NOT NULL DEFAULT 'public',
      ADD COLUMN IF NOT EXISTS sponsor_club_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS preferred_club_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      ADD COLUMN IF NOT EXISTS athlete_note TEXT,
      ADD COLUMN IF NOT EXISTS is_sponsored_submission BOOLEAN NOT NULL DEFAULT FALSE
  `);
  await pool.query(`ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS sponsor_ad_image_url TEXT, ADD COLUMN IF NOT EXISTS sponsor_ad_title VARCHAR(255), ADD COLUMN IF NOT EXISTS sponsor_ad_link VARCHAR(500), ADD COLUMN IF NOT EXISTS sponsor_carousel_id INTEGER`);
  await pool.query("CREATE INDEX IF NOT EXISTS videos_sponsor_inbox_idx ON videos(sponsor_club_user_id, visibility, created_at DESC)");
  await pool.query("CREATE INDEX IF NOT EXISTS videos_preferred_club_idx ON videos(preferred_club_id) WHERE preferred_club_id IS NOT NULL");
}

module.exports = migrateSponsorship;
