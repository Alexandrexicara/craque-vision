const pool = require('./config/database');

async function migrateIndependentSponsors() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS independent_sponsors (
      id SERIAL PRIMARY KEY,
      name VARCHAR(180) NOT NULL,
      company_name VARCHAR(180) NOT NULL,
      email VARCHAR(255) NOT NULL UNIQUE,
      password_hash TEXT NOT NULL,
      status VARCHAR(20) NOT NULL DEFAULT 'pending_payment'
        CHECK (status IN ('pending_payment', 'active', 'suspended', 'expired')),
      payment_provider VARCHAR(30),
      payment_reference VARCHAR(255),
      paid_until TIMESTAMPTZ,
      stripe_customer_id VARCHAR(255),
      stripe_subscription_id VARCHAR(255),
      stripe_checkout_session_id VARCHAR(255),
      stripe_subscription_status VARCHAR(40),
      image_url TEXT,
      destination_url TEXT,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query('ALTER TABLE independent_sponsors ADD COLUMN IF NOT EXISTS stripe_customer_id VARCHAR(255)');
  await pool.query('ALTER TABLE independent_sponsors ADD COLUMN IF NOT EXISTS stripe_subscription_id VARCHAR(255)');
  await pool.query('ALTER TABLE independent_sponsors ADD COLUMN IF NOT EXISTS stripe_checkout_session_id VARCHAR(255)');
  await pool.query('ALTER TABLE independent_sponsors ADD COLUMN IF NOT EXISTS stripe_subscription_status VARCHAR(40)');
  await pool.query('ALTER TABLE carousel ADD COLUMN IF NOT EXISTS sponsor_id INTEGER REFERENCES independent_sponsors(id) ON DELETE SET NULL');
  await pool.query('ALTER TABLE carousel ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ');
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS carousel_independent_sponsor_unique ON carousel(sponsor_id) WHERE sponsor_id IS NOT NULL');
  await pool.query('CREATE INDEX IF NOT EXISTS independent_sponsors_status_idx ON independent_sponsors(status, created_at DESC)');
  await pool.query('CREATE INDEX IF NOT EXISTS independent_sponsors_stripe_subscription_idx ON independent_sponsors(stripe_subscription_id)');
}
module.exports = migrateIndependentSponsors;
