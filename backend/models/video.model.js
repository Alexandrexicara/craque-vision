const pool = require('../config/database');

class Video {
  static async create(videoData) {
    const { athlete_id, video_url, thumbnail, title, type, description, payment_proof, preferred_club_id, athlete_note, club_tenant_id = null } = videoData;

    const query = `
      INSERT INTO videos (athlete_id, video_url, thumbnail, title, type, description, payment_proof, preferred_club_id, athlete_note, club_tenant_id)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *
    `;

    const values = [athlete_id, video_url, thumbnail, title, type, description, payment_proof, preferred_club_id || null, athlete_note || null, club_tenant_id];
    const result = await pool.query(query, values);
    return result.rows[0];
  }

  // apply24h: true = aplica delay de 24h (apenas olheiros não-Elite)
  static async findByAthleteId(athleteId, apply24h = false, tenantId = null) {
    const query = `
      SELECT v.* FROM videos v
      JOIN athletes a ON v.athlete_id = a.id
      WHERE v.athlete_id = $1 AND a.club_tenant_id IS NOT DISTINCT FROM $2
      AND v.status = 'approved' AND v.visibility = 'public'
      ${apply24h ? "AND v.created_at <= NOW() - INTERVAL '24 hours'" : ''}
      ORDER BY v.created_at DESC
    `;
    const result = await pool.query(query, [athleteId, tenantId]);
    return result.rows;
  }

  // Retorna TODOS os vídeos do atleta (qualquer status) - para o próprio atleta
  static async findByAthleteIdAll(athleteId) {
    const query = `
      SELECT * FROM videos 
      WHERE athlete_id = $1
      ORDER BY created_at DESC
    `;
    const result = await pool.query(query, [athleteId]);
    return result.rows;
  }

  static async findById(id, tenantId = null) {
    const query = `
      SELECT v.*, a.user_id, u.name as athlete_name
      FROM videos v
      JOIN athletes a ON v.athlete_id = a.id
      JOIN users u ON a.user_id = u.id
      WHERE v.id = $1 AND a.club_tenant_id IS NOT DISTINCT FROM $2
    `;
    const result = await pool.query(query, [id, tenantId]);
    return result.rows[0];
  }

  // apply24h: true = aplica delay de 24h (apenas olheiros não-Elite)
  static async getFeatured(limit = 6, apply24h = false, tenantId = null) {
    const query = `
      SELECT v.*, a.user_id, u.name as athlete_name, a.sport
      FROM videos v
      JOIN athletes a ON v.athlete_id = a.id
      JOIN users u ON a.user_id = u.id
      WHERE v.status = 'approved' AND COALESCE(v.visibility, 'public') = 'public'
      AND a.club_tenant_id IS NOT DISTINCT FROM $2
      ${apply24h ? "AND v.created_at <= NOW() - INTERVAL '24 hours'" : ''}
      ORDER BY v.created_at DESC
      LIMIT $1
    `;
    const result = await pool.query(query, [limit, tenantId]);
    return result.rows;
  }

  static async delete(id) {
    const query = 'DELETE FROM videos WHERE id = $1 RETURNING *';
    const result = await pool.query(query, [id]);
    return result.rows[0];
  }
}

module.exports = Video;
