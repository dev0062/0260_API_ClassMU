const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');

const router = express.Router();

// POST /api/auth/login (REQ-AUTH-1..4)
router.post('/login', async (req, res) => {
  const { nomor_induk, password } = req.body || {};

  if (!nomor_induk || !password) {
    return res.status(400).json({ message: 'Username dan Password wajib diisi' });
  }

  try {
    const { rows } = await pool.query(
      `SELECT id_user, nomor_induk, nama_lengkap, email, password_hash, role, prodi, is_active, created_at, updated_at
       FROM users
       WHERE LOWER(nomor_induk) = LOWER($1) OR LOWER(email) = LOWER($1)
       LIMIT 1`,
      [nomor_induk.trim()]
    );

    if (rows.length === 0) {
      return res.status(401).json({ message: 'NIM/NIDN atau password salah' });
    }

    const user = rows[0];
    const passwordValid = await bcrypt.compare(password, user.password_hash);
    if (!passwordValid) {
      return res.status(401).json({ message: 'NIM/NIDN atau password salah' });
    }

    if (!user.is_active) {
      return res.status(403).json({ message: 'Akun Anda dinonaktifkan, hubungi Admin.' });
    }

    const token = jwt.sign(
      { id_user: user.id_user, role: user.role, nomor_induk: user.nomor_induk },
      process.env.JWT_SECRET || 'classmu_dev_secret',
      { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
    );

    return res.json({
      token,
      user: {
        id_user: String(user.id_user),
        nomor_induk: user.nomor_induk,
        nama_lengkap: user.nama_lengkap,
        email: user.email,
        role: user.role,
        prodi: user.prodi,
        is_active: user.is_active,
        created_at: user.created_at,
        updated_at: user.updated_at,
      },
    });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ message: 'Terjadi kesalahan pada server.' });
  }
});

module.exports = router;
