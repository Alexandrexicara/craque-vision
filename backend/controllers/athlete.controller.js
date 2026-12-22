const Athlete = require('../models/athlete.model');
const User = require('../models/user.model');
const pool = require('../config/database');

exports.createProfile = async (req, res) => {
  try {
    const userId = req.userId;
    const athleteData = { ...req.body, user_id: userId, club_tenant_id: req.user?.club_tenant_id || null };

    const existingProfile = await Athlete.findByUserId(userId);
    if (existingProfile) {
      return res.status(400).json({ error: 'Perfil de atleta já existe' });
    }

    const athlete = await Athlete.create(athleteData);
    res.status(201).json({
      message: 'Perfil de atleta criado com sucesso',
      athlete
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getProfile = async (req, res) => {
  try {
    const userId = req.userId;
    const athlete = await Athlete.findByUserId(userId);

    if (!athlete) {
      return res.status(404).json({ error: 'Perfil de atleta não encontrado' });
    }

    res.json(athlete);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getAthleteById = async (req, res) => {
  try {
    const { id } = req.params;
    if (req.adminAccessOverride && req.adminAccessRole === 'exclusive_club' && !req.user?.club_tenant_id) return res.status(404).json({ error: 'Atleta não encontrado.' });
    if (req.user?.user_type === 'club' && req.user.club_tenant_id) {
      if (!req.adminAccessOverride) {
        const active = await pool.query("SELECT id FROM club_tenants WHERE id = $1 AND owner_user_id = $2 AND status = 'active' LIMIT 1", [req.user.club_tenant_id, req.userId]);
        if (!active.rows[0]) return res.status(404).json({ error: 'Ambiente exclusivo indisponível.' });
      }
    }
    if (req.user?.user_type === 'athlete' && req.user.club_tenant_id) {
      const own = await Athlete.findByUserId(req.userId);
      if (!own || Number(own.id) !== Number(id)) return res.status(404).json({ error: 'Atleta não encontrado.' });
    }
    const athlete = await Athlete.findById(id, req.user?.club_tenant_id || null);

    if (!athlete) {
      return res.status(404).json({ error: 'Atleta não encontrado' });
    }

    res.json(athlete);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.updateProfile = async (req, res) => {
  try {
    const userId = req.userId;
    const athlete = await Athlete.findByUserId(userId);

    if (!athlete) {
      return res.status(404).json({ error: 'Perfil de atleta não encontrado' });
    }

    const updatedAthlete = await Athlete.update(athlete.id, req.body);
    res.json({
      message: 'Perfil atualizado com sucesso',
      athlete: updatedAthlete
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.searchAthletes = async (req, res) => {
  try {
    if (req.adminAccessOverride && req.adminAccessRole === 'exclusive_club' && !req.user?.club_tenant_id) return res.json([]);
    if (req.user?.user_type === 'club' && req.user.club_tenant_id) {
      if (!req.adminAccessOverride) {
        const active = await pool.query("SELECT id FROM club_tenants WHERE id = $1 AND owner_user_id = $2 AND status = 'active' LIMIT 1", [req.user.club_tenant_id, req.userId]);
        if (!active.rows[0]) return res.json([]);
      }
    }
    if (req.user?.user_type === 'athlete' && req.user.club_tenant_id) {
      const own = await Athlete.findByUserId(req.userId);
      return res.json(own ? [own] : []);
    }
    const filters = req.query;
    const athletes = await Athlete.search(filters, req.user?.club_tenant_id || null);
    res.json(athletes);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getAllAthletes = async (req, res) => {
  try {
    if (req.adminAccessOverride && req.adminAccessRole === 'exclusive_club' && !req.user?.club_tenant_id) return res.json([]);
    if (req.user?.user_type === 'club' && req.user.club_tenant_id) {
      if (!req.adminAccessOverride) {
        const active = await pool.query("SELECT id FROM club_tenants WHERE id = $1 AND owner_user_id = $2 AND status = 'active' LIMIT 1", [req.user.club_tenant_id, req.userId]);
        if (!active.rows[0]) return res.json([]);
      }
    }
    if (req.user?.user_type === 'athlete' && req.user.club_tenant_id) {
      const own = await Athlete.findByUserId(req.userId);
      return res.json(own ? [own] : []);
    }
    const athletes = await Athlete.search({}, req.user?.club_tenant_id || null);
    res.json(athletes);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
