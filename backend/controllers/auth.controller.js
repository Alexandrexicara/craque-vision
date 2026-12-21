const jwt = require('jsonwebtoken');
const User = require('../models/user.model');

const generateToken = (userId) => {
  return jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: '7d' });
};

exports.register = async (req, res) => {
  try {
    const { name, email, password, user_type, club_slug } = req.body;

    // Contas administrativas nunca podem ser criadas pelo cadastro público.
    const allowedUserTypes = ['athlete', 'scout', 'club'];
    if (!allowedUserTypes.includes(user_type)) {
      return res.status(400).json({ error: 'Tipo de usuário inválido' });
    }
    if (!name || !email || !password || String(password).length < 8) {
      return res.status(400).json({ error: 'Informe nome, e-mail e senha com pelo menos 8 caracteres' });
    }

    const existingUser = await User.findByEmail(email);
    if (existingUser) {
      return res.status(400).json({ error: 'Email já cadastrado' });
    }

    let club_tenant_id = null;
    if (club_slug) {
      if (user_type !== 'athlete') {
        return res.status(400).json({ error: 'O endereço exclusivo é válido somente para cadastro de atleta.' });
      }
      const tenant = await require('../config/database').query(
        "SELECT id FROM club_tenants WHERE slug = $1 AND status = 'active' LIMIT 1",
        [String(club_slug).toLowerCase().trim()]
      );
      if (!tenant.rows[0]) {
        return res.status(404).json({ error: 'Este ambiente de clube não está ativo ou não foi encontrado.' });
      }
      club_tenant_id = tenant.rows[0].id;
    }

    const user = await User.create({ name, email, password, user_type, club_tenant_id });
    const token = generateToken(user.id);

    res.status(201).json({
      message: 'Usuário criado com sucesso',
      user: {
        ...user,
        avatar: null,
        club_tenant_id: user.club_tenant_id || null
      },
      token
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;

    const user = await User.findByEmail(email);
    if (!user) {
      return res.status(401).json({ error: 'Email ou senha inválidos' });
    }

    const isValidPassword = await User.comparePassword(password, user.password);
    if (!isValidPassword) {
      return res.status(401).json({ error: 'Email ou senha inválidos' });
    }

    const token = generateToken(user.id);

    res.json({
      message: 'Login realizado com sucesso',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        user_type: user.user_type,
        avatar: user.avatar || null,
        club_tenant_id: user.club_tenant_id || null
      },
      token
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

exports.getProfile = async (req, res) => {
  try {
    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({ error: 'Usuário não encontrado' });
    }
    res.json(user);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
