const pool = require('./config/database');

async function migrateExclusivePlatform() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS club_tenants (
      id SERIAL PRIMARY KEY,
      owner_user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      name VARCHAR(180) NOT NULL,
      slug VARCHAR(80) NOT NULL UNIQUE,
      status VARCHAR(30) NOT NULL DEFAULT 'pending_setup'
        CHECK (status IN ('pending_setup', 'pending_payment', 'active', 'suspended', 'cancelled')),
      logo_url TEXT,
      cover_url TEXT,
      sponsor_image_url TEXT,
      sponsor_url TEXT,
      custom_domain VARCHAR(255),
      setup_price NUMERIC(10,2) NOT NULL DEFAULT 10000.00,
      monthly_price NUMERIC(10,2) NOT NULL DEFAULT 1000.00,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await pool.query(`
    ALTER TABLE club_tenants
      ADD COLUMN IF NOT EXISTS setup_payment_status VARCHAR(30) NOT NULL DEFAULT 'pending',
      ADD COLUMN IF NOT EXISTS sumup_checkout_id VARCHAR(255),
      ADD COLUMN IF NOT EXISTS sumup_reference VARCHAR(255),
      ADD COLUMN IF NOT EXISTS mp_preapproval_id VARCHAR(255),
      ADD COLUMN IF NOT EXISTS mp_status VARCHAR(40) NOT NULL DEFAULT 'not_started',
      ADD COLUMN IF NOT EXISTS mp_next_payment_date TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS mp_last_payment_at TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS mp_overdue_since TIMESTAMPTZ,
      ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ
  `);
  await pool.query(`
    CREATE TABLE IF NOT EXISTS exclusive_platform_payments (
      id BIGSERIAL PRIMARY KEY,
      tenant_id INTEGER NOT NULL REFERENCES club_tenants(id) ON DELETE CASCADE,
      provider VARCHAR(20) NOT NULL CHECK (provider IN ('sumup', 'mercadopago')),
      purpose VARCHAR(30) NOT NULL CHECK (purpose IN ('setup', 'maintenance')),
      external_id VARCHAR(255),
      external_reference VARCHAR(255) NOT NULL UNIQUE,
      amount NUMERIC(10,2) NOT NULL,
      currency VARCHAR(10) NOT NULL DEFAULT 'BRL',
      status VARCHAR(30) NOT NULL DEFAULT 'pending',
      raw_status VARCHAR(80),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE(provider, external_id)
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS exclusive_platform_payments_tenant_idx ON exclusive_platform_payments(tenant_id, created_at DESC)');
  await pool.query('CREATE INDEX IF NOT EXISTS exclusive_platform_payments_external_idx ON exclusive_platform_payments(provider, external_id)');
  await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS club_tenant_id INTEGER REFERENCES club_tenants(id) ON DELETE SET NULL');
  await pool.query('ALTER TABLE athletes ADD COLUMN IF NOT EXISTS club_tenant_id INTEGER REFERENCES club_tenants(id) ON DELETE SET NULL');
  await pool.query('ALTER TABLE videos ADD COLUMN IF NOT EXISTS club_tenant_id INTEGER REFERENCES club_tenants(id) ON DELETE SET NULL');
  await pool.query('CREATE INDEX IF NOT EXISTS users_club_tenant_id_idx ON users(club_tenant_id)');
  await pool.query('CREATE INDEX IF NOT EXISTS athletes_club_tenant_id_idx ON athletes(club_tenant_id)');
  await pool.query('CREATE INDEX IF NOT EXISTS videos_club_tenant_id_idx ON videos(club_tenant_id)');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS video_upload_tokens (
      jti UUID PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      public_id TEXT NOT NULL,
      format VARCHAR(20) NOT NULL,
      version BIGINT NOT NULL,
      expires_at TIMESTAMPTZ NOT NULL,
      consumed_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS video_upload_tokens_expiry_idx ON video_upload_tokens(expires_at)');

  await pool.query(`
    CREATE OR REPLACE FUNCTION update_club_tenants_updated_at()
    RETURNS TRIGGER AS $$
    BEGIN
      NEW.updated_at = CURRENT_TIMESTAMP;
      RETURN NEW;
    END;
    $$ LANGUAGE plpgsql
  `);
  await pool.query('DROP TRIGGER IF EXISTS club_tenants_updated_at ON club_tenants');
  await pool.query(`
    CREATE TRIGGER club_tenants_updated_at
    BEFORE UPDATE ON club_tenants
    FOR EACH ROW EXECUTE FUNCTION update_club_tenants_updated_at()
  `);
  console.log('Exclusive club platform schema ready');
}

module.exports = migrateExclusivePlatform;
