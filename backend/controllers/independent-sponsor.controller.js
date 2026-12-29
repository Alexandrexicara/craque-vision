const pool = require('../config/database');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cloudinary = require('../config/cloudinary');
const stream = require('stream');
const Carousel = require('../models/carousel.model');

const safeSponsor = (s) => ({
  id: s.id, name: s.name, company_name: s.company_name, email: s.email,
  status: s.status, paid_until: s.paid_until, image_url: s.image_url,
  destination_url: s.destination_url, created_at: s.created_at
});
const tokenFor = (id) => jwt.sign({ sponsorId: id, independentSponsor: true }, process.env.JWT_SECRET, { expiresIn: '30d' });

exports.register = async (req, res) => {
  try {
    const { name, company_name, email, password } = req.body;
    if (!name?.trim() || !company_name?.trim() || !email?.trim() || !password || String(password).length < 8) {
      return res.status(400).json({ error: 'Informe responsável, empresa, e-mail e senha com pelo menos 8 caracteres.' });
    }
    const exists = await pool.query('SELECT id FROM independent_sponsors WHERE lower(email) = lower($1)', [email.trim()]);
    if (exists.rows[0]) return res.status(409).json({ error: 'Este e-mail já possui cadastro de patrocinador.' });
    const hash = await bcrypt.hash(password, 12);
    const result = await pool.query(`
      INSERT INTO independent_sponsors (name, company_name, email, password_hash)
      VALUES ($1,$2,lower($3),$4)
      RETURNING *
    `, [name.trim(), company_name.trim(), email.trim(), hash]);
    const sponsor = result.rows[0];
    res.status(201).json({
      message: 'Cadastro criado. A ativação será liberada após a confirmação do pagamento.',
      sponsor: safeSponsor(sponsor), token: tokenFor(sponsor.id)
    });
  } catch (e) { res.status(500).json({ error: 'Não foi possível criar o cadastro de patrocinador.' }); }
};

exports.login = async (req, res) => {
  try {
    const { email, password } = req.body;
    const result = await pool.query('SELECT * FROM independent_sponsors WHERE lower(email) = lower($1)', [String(email || '').trim()]);
    const sponsor = result.rows[0];
    if (!sponsor || !(await bcrypt.compare(String(password || ''), sponsor.password_hash))) {
      return res.status(401).json({ error: 'E-mail ou senha inválidos.' });
    }
    res.json({ sponsor: safeSponsor(sponsor), token: tokenFor(sponsor.id) });
  } catch (e) { res.status(500).json({ error: 'Não foi possível entrar na conta.' }); }
};

exports.authenticate = async (req, res, next) => {
  try {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) return res.status(401).json({ error: 'Entre na sua conta de patrocinador.' });
    const decoded = jwt.verify(header.slice(7), process.env.JWT_SECRET);
    if (!decoded.independentSponsor || !decoded.sponsorId) return res.status(401).json({ error: 'Sessão de patrocinador inválida.' });
    const result = await pool.query('SELECT * FROM independent_sponsors WHERE id = $1', [decoded.sponsorId]);
    if (!result.rows[0]) return res.status(401).json({ error: 'Conta de patrocinador não encontrada.' });
    req.sponsor = result.rows[0];
    next();
  } catch (e) { res.status(401).json({ error: 'Sessão expirada. Entre novamente.' }); }
};

exports.me = async (req, res) => res.json({ sponsor: safeSponsor(req.sponsor) });

function uploadToCloudinary(buffer) {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      { folder: 'craque-vision/independent-sponsors', resource_type: 'image' },
      (error, result) => error ? reject(error) : resolve(result.secure_url)
    );
    const input = new stream.PassThrough();
    input.end(buffer);
    input.pipe(uploadStream);
  });
}

exports.saveAdvertisement = async (req, res) => {
  try {
    if (req.sponsor.status !== 'active' || !req.sponsor.paid_until || new Date(req.sponsor.paid_until) <= new Date()) {
      return res.status(403).json({ error: 'O anúncio será liberado depois da confirmação do pagamento do patrocínio mensal.' });
    }
    if (!req.file) return res.status(400).json({ error: 'Selecione a imagem da empresa.' });
    let destination;
    try {
      destination = new URL(String(req.body.destination_url || '').trim());
      if (!['http:', 'https:'].includes(destination.protocol)) throw new Error('invalid');
    } catch {
      return res.status(400).json({ error: 'Informe um link válido de site, rede social ou WhatsApp.' });
    }
    const imageUrl = await uploadToCloudinary(req.file.buffer);
    const title = req.body.title?.trim() || req.sponsor.company_name;
    const saved = await pool.query(`
      UPDATE independent_sponsors
      SET image_url = $1, destination_url = $2, updated_at = NOW()
      WHERE id = $3 RETURNING *
    `, [imageUrl, destination.toString(), req.sponsor.id]);
    const sponsor = saved.rows[0];
    const existing = await pool.query('SELECT id FROM carousel WHERE sponsor_id = $1', [sponsor.id]);
    const ad = existing.rows[0]
      ? await Carousel.update(existing.rows[0].id, { image_url: imageUrl, title, link: destination.toString(), is_active: true, expires_at: sponsor.paid_until })
      : await pool.query(`
          INSERT INTO carousel (image_url, title, link, sort_order, is_active, sponsor_id, expires_at)
          VALUES ($1,$2,$3,0,true,$4,$5) RETURNING *
        `, [imageUrl, title, destination.toString(), sponsor.id, sponsor.paid_until]).then(r => r.rows[0]);
    res.status(200).json({ message: 'Anúncio atualizado e publicado no carrossel.', sponsor: safeSponsor(sponsor), advertisement: ad });
  } catch (e) { res.status(500).json({ error: 'Não foi possível salvar o anúncio.' }); }
};

exports.adminList = async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT id, name, company_name, email, status, paid_until, image_url, destination_url, created_at
      FROM independent_sponsors ORDER BY created_at DESC
    `);
    res.json(result.rows);
  } catch (e) { res.status(500).json({ error: e.message }); }
};

exports.adminSetStatus = async (req, res) => {
  try {
    const { status, paid_until } = req.body;
    if (!['active', 'pending_payment', 'suspended', 'expired'].includes(status)) {
      return res.status(400).json({ error: 'Status inválido.' });
    }
    if (status === 'active' && (!paid_until || !Number.isFinite(Date.parse(paid_until)) || Date.parse(paid_until) <= Date.now())) {
      return res.status(400).json({ error: 'Para ativar, informe a data final do período pago.' });
    }
    const result = await pool.query(`
      UPDATE independent_sponsors SET status = $1, paid_until = $2, updated_at = NOW()
      WHERE id = $3 RETURNING *
    `, [status, status === 'active' ? paid_until : null, req.params.id]);
    if (!result.rows[0]) return res.status(404).json({ error: 'Patrocinador não encontrado.' });
    if (status !== 'active') {
      await pool.query('UPDATE carousel SET is_active = false WHERE sponsor_id = $1', [req.params.id]);
    } else {
      const s = result.rows[0];
      if (s.image_url && s.destination_url) {
        const existing = await pool.query('SELECT id FROM carousel WHERE sponsor_id = $1', [s.id]);
        if (existing.rows[0]) {
          await Carousel.update(existing.rows[0].id, { is_active: true, expires_at: s.paid_until });
        } else {
          await pool.query(`INSERT INTO carousel (image_url,title,link,sort_order,is_active,sponsor_id,expires_at)
            VALUES ($1,$2,$3,0,true,$4,$5)`, [s.image_url,s.company_name,s.destination_url,s.id,s.paid_until]);
        }
      }
    }
    res.json({ message: status === 'active' ? 'Patrocínio ativado.' : 'Status atualizado.', sponsor: safeSponsor(result.rows[0]) });
  } catch (e) { res.status(500).json({ error: e.message }); }
};
