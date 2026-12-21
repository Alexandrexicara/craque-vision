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
  await pool.query('ALTER TABLE users ADD COLUMN IF NOT EXISTS club_tenant_id INTEGER REFERENCES club_tenants(id) ON DELETE SET NULL');
  await pool.query('ALTER TABLE athletes ADD COLUMN IF NOT EXISTS club_tenant_id INTEGER REFERENCES club_tenants(id) ON DELETE SET NULL');
  await pool.query('ALTER TABLE videos ADD COLUMN IF NOT EXISTS club_tenant_id INTEGER REFERENCES club_tenants(id) ON DELETE SET NULL');
  await pool.query('CREATE INDEX IF NOT EXISTS users_club_tenant_id_idx ON users(club_tenant_id)');
  await pool.query('CREATE INDEX IF NOT EXISTS athletes_club_tenant_id_idx ON athletes(club_tenant_id)');
  await pool.query('CREATE INDEX IF NOT EXISTS videos_club_tenant_id_idx ON videos(club_tenant_id)');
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
