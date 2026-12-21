const pool = require('../config/database');

const normalizeSlug = (value) => String(value || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .trim()
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '')
  .slice(0, 80);

const publicTenantFields = `
  id, name, slug, logo_url, cover_url, sponsor_image_url, sponsor_url, status
`;

exports.getMine = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, owner_user_id, name, slug, status, logo_url, cover_url,
              sponsor_image_url, sponsor_url, custom_domain,
              setup_price, monthly_price, created_at, updated_at
       FROM club_tenants WHERE owner_user_id = $1 LIMIT 1`,
      [req.userId]
    );
    return res.json({ tenant: result.rows[0] || null });
  } catch (error) {
    return res.status(500).json({ error: 'Não foi possível consultar a plataforma exclusiva.' });
  }
};

exports.createMine = async (req, res) => {
  try {
    const name = String(req.body.name || '').trim();
    const slug = normalizeSlug(req.body.slug || name);
    if (name.length < 2 || name.length > 180) {
      return res.status(400).json({ error: 'Informe o nome do clube (2 a 180 caracteres).' });
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length < 3) {
      return res.status(400).json({ error: 'Escolha um endereço com pelo menos 3 caracteres: letras, números e hífens.' });
    }

    const existing = await pool.query('SELECT id FROM club_tenants WHERE owner_user_id = $1', [req.userId]);
    if (existing.rows[0]) {
      return res.status(409).json({ error: 'Este usuário já possui uma configuração de plataforma exclusiva.' });
    }

    const created = await pool.query(
      `INSERT INTO club_tenants (owner_user_id, name, slug)
       VALUES ($1, $2, $3)
       RETURNING id, owner_user_id, name, slug, status, logo_url, cover_url,
                 sponsor_image_url, sponsor_url, setup_price, monthly_price, created_at`,
      [req.userId, name, slug]
    );
    return res.status(201).json({
      message: 'Configuração inicial criada. A plataforma ainda não está ativa nem disponível ao público.',
      tenant: created.rows[0]
    });
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ error: 'Esse endereço já está sendo usado. Escolha outro.' });
    }
    return res.status(500).json({ error: 'Não foi possível criar a configuração do clube.' });
  }
};

exports.updateBranding = async (req, res) => {
  try {
    const allowed = ['name', 'logo_url', 'cover_url', 'sponsor_image_url', 'sponsor_url', 'custom_domain'];
    const updates = [];
    const values = [];
    for (const field of allowed) {
      if (Object.prototype.hasOwnProperty.call(req.body, field)) {
        const value = req.body[field] == null ? null : String(req.body[field]).trim();
        if (value && value.length > (field === 'name' ? 180 : 1000)) {
          return res.status(400).json({ error: 'Um dos campos informados excede o tamanho permitido.' });
        }
        if (['logo_url', 'cover_url', 'sponsor_image_url', 'sponsor_url'].includes(field) &&
            value && !/^https:\/\//i.test(value)) {
          return res.status(400).json({ error: 'As imagens e links devem usar endereços HTTPS.' });
        }
        values.push(value);
        updates.push(`${field} = $${values.length}`);
      }
    }
    if (!updates.length) return res.status(400).json({ error: 'Nenhum campo de personalização foi informado.' });
    values.push(req.userId);
    const result = await pool.query(
      `UPDATE club_tenants SET ${updates.join(', ')}
       WHERE owner_user_id = $${values.length}
       RETURNING id, name, slug, status, logo_url, cover_url, sponsor_image_url, sponsor_url, custom_domain`,
      values
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'Crie primeiro a configuração da plataforma exclusiva.' });
    return res.json({ message: 'Personalização salva.', tenant: result.rows[0] });
  } catch (error) {
    return res.status(500).json({ error: 'Não foi possível salvar a personalização.' });
  }
};

exports.checkSlug = async (req, res) => {
  const slug = normalizeSlug(req.params.slug);
  if (slug.length < 3) return res.status(400).json({ available: false, error: 'Endereço muito curto.' });
  try {
    const result = await pool.query('SELECT 1 FROM club_tenants WHERE slug = $1 LIMIT 1', [slug]);
    return res.json({ slug, available: result.rowCount === 0 });
  } catch (error) {
    return res.status(500).json({ error: 'Não foi possível verificar o endereço.' });
  }
};

exports.getPublic = async (req, res) => {
  try {
    const slug = normalizeSlug(req.params.slug);
    const result = await pool.query(
      `SELECT ${publicTenantFields} FROM club_tenants
       WHERE slug = $1 AND status = 'active' LIMIT 1`,
      [slug]
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'Plataforma exclusiva não encontrada ou ainda não ativada.' });
    return res.json({ tenant: result.rows[0] });
  } catch (error) {
    return res.status(500).json({ error: 'Não foi possível carregar a plataforma do clube.' });
  }
};

exports.join = async (req, res) => {
  try {
    const slug = normalizeSlug(req.params.slug);
    const result = await pool.query(
      `SELECT id FROM club_tenants WHERE slug = $1 AND status = 'active' LIMIT 1`,
      [slug]
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'Plataforma do clube não encontrada ou ainda não ativada.' });
    const tenantId = result.rows[0].id;
    await pool.query(
      `UPDATE users SET club_tenant_id = $1 WHERE id = $2 AND user_type = 'athlete'`,
      [tenantId, req.userId]
    );
    const athlete = await pool.query(
      'UPDATE athletes SET club_tenant_id = $1 WHERE user_id = $2 RETURNING id',
      [tenantId, req.userId]
    );
    return res.json({ message: 'Vínculo com o clube registrado.', club_tenant_id: tenantId, athlete_profile_updated: !!athlete.rows[0] });
  } catch (error) {
    return res.status(500).json({ error: 'Não foi possível vincular o cadastro ao clube.' });
  }
};
