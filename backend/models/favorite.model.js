const pool = require('../config/database');

class Favorite {
  static async create(favoriteData) {
    const { user_id, athlete_id } = favoriteData;

    const query = `
      INSERT INTO favorites (user_id, athlete_id)
      VALUES ($1, $2)
      RETURNING *
    `;

    const values = [user_id, athlete_id];
    const result = await pool.query(query, values);
    return result.rows[0];
  }

  static async findByUserId(userId, tenantId = null) {
    const query = `
      SELECT f.*, a.*, u.name as athlete_name
      FROM favorites f
      JOIN athletes a ON f.athlete_id = a.id
      JOIN users u ON a.user_id = u.id
      WHERE f.user_id = $1 AND a.club_tenant_id IS NOT DISTINCT FROM $2
      ORDER BY f.created_at DESC
    `;
    const result = await pool.query(query, [userId, tenantId]);
    return result.rows;
  }

  static async findByUserAndAthlete(userId, athleteId, tenantId = null) {
    const query = `
      SELECT f.* FROM favorites f
      JOIN athletes a ON a.id = f.athlete_id
      WHERE f.user_id = $1 AND f.athlete_id = $2
        AND a.club_tenant_id IS NOT DISTINCT FROM $3
    `;
    const result = await pool.query(query, [userId, athleteId, tenantId]);
    return result.rows[0];
  }

  static async delete(userId, athleteId, tenantId = null) {
    const query = `
      DELETE FROM favorites f
      WHERE f.user_id = $1 AND f.athlete_id = $2
        AND EXISTS (SELECT 1 FROM athletes a WHERE a.id = f.athlete_id AND a.club_tenant_id IS NOT DISTINCT FROM $3)
      RETURNING f.*
    `;
    const result = await pool.query(query, [userId, athleteId, tenantId]);
    return result.rows[0];
  }
}

module.exports = Favorite;
