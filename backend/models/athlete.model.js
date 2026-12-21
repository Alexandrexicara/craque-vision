const pool = require('../config/database');

class Athlete {
  static async create(athleteData) {
    const {
      user_id, sport, category, position, weight, height,
      city, state, country, birth_date, dominant_foot,
      current_club, bio, description, goals,
      whatsapp, instagram, profile_photo, club_tenant_id = null
    } = athleteData;

    const query = `
      INSERT INTO athletes (
        user_id, sport, category, position, weight, height,
        city, state, country, birth_date, dominant_foot,
        current_club, bio, description, goals,
        whatsapp, instagram, profile_photo, club_tenant_id
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
      RETURNING *
    `;

    const values = [
      user_id, sport, category, position, weight, height,
      city, state, country, birth_date, dominant_foot,
      current_club, bio, description, goals,
      whatsapp, instagram, profile_photo, club_tenant_id
    ];

    const result = await pool.query(query, values);
    return result.rows[0];
  }

  static async findByUserId(userId) {
    const query = `
      SELECT a.*, u.name, u.email, u.avatar
      FROM athletes a
      JOIN users u ON a.user_id = u.id
      WHERE a.user_id = $1
    `;
    const result = await pool.query(query, [userId]);
    return result.rows[0];
  }

  static async findById(id, tenantId = null) {
    const query = `
      SELECT a.*, u.name, u.email, u.avatar
      FROM athletes a 
      JOIN users u ON a.user_id = u.id 
      WHERE a.id = $1 AND a.club_tenant_id IS NOT DISTINCT FROM $2
    `;
    const result = await pool.query(query, [id, tenantId]);
    return result.rows[0];
  }

  static async search(filters, tenantId = null) {
    let query = `
      SELECT a.*, u.name, u.avatar
      FROM athletes a 
      JOIN users u ON a.user_id = u.id 
      WHERE u.is_active = true AND a.club_tenant_id IS NOT DISTINCT FROM $1
    `;
    const values = [tenantId];
    let paramCount = 1;

    // Busca unificada: nome, posição, esporte, cidade
    if (filters.q) {
      paramCount++;
      query += ` AND (
        u.name ILIKE $${paramCount} OR 
        a.position ILIKE $${paramCount} OR 
        a.sport ILIKE $${paramCount} OR
        a.city ILIKE $${paramCount} OR
        a.current_club ILIKE $${paramCount}
      )`;
      values.push(`%${filters.q}%`);
    }
    if (filters.sport) {
      paramCount++;
      query += ` AND a.sport ILIKE $${paramCount}`;
      values.push(`%${filters.sport}%`);
    }
    if (filters.category) {
      paramCount++;
      query += ` AND a.category ILIKE $${paramCount}`;
      values.push(`%${filters.category}%`);
    }
    if (filters.state) {
      paramCount++;
      query += ` AND a.state ILIKE $${paramCount}`;
      values.push(`%${filters.state}%`);
    }
    if (filters.position) {
      paramCount++;
      query += ` AND a.position ILIKE $${paramCount}`;
      values.push(`%${filters.position}%`);
    }

    query += ' ORDER BY a.created_at DESC';

    const result = await pool.query(query, values);
    return result.rows;
  }

  static async update(id, athleteData) {
    const fields = [];
    const values = [];
    let paramCount = 0;

    const allowedFields = new Set(['sport', 'category', 'position', 'weight', 'height', 'city', 'state', 'country', 'birth_date', 'dominant_foot', 'current_club', 'bio', 'description', 'goals', 'whatsapp', 'instagram', 'profile_photo', 'historic', 'is_public']);
    for (const [key, value] of Object.entries(athleteData)) {
      if (allowedFields.has(key) && value !== undefined) {
        paramCount++;
        fields.push(`${key} = $${paramCount}`);
        values.push(value);
      }
    }

    if (fields.length === 0) return null;

    paramCount++;
    values.push(id);

    const query = `
      UPDATE athletes 
      SET ${fields.join(', ')} 
      WHERE id = $${paramCount} 
      RETURNING *
    `;

    const result = await pool.query(query, values);
    return result.rows[0];
  }
}

module.exports = Athlete;
