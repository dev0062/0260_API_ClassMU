const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { authenticateToken, requireRole } = require('../middleware/auth');

const router = express.Router();

// Semua endpoint /api/users hanya untuk role ADMIN (REQ-ADM-1..5)
router.use(authenticateToken, requireRole('ADMIN'));

// GET /api/users (REQ-ADM-1 & REQ-ADM-2)
router.get('/', async (req, res) => {
  try {
    const { rows } = await pool.query(
      `SELECT id_user, nomor_induk, nama_lengkap, email, role, prodi, is_active, created_at, updated_at
       FROM users
       ORDER BY created_at DESC`
    );
    return res.json(rows.map((u) => ({ ...u, id_user: String(u.id_user) })));
  } catch (err) {
    console.error('Get users error:', err);
    return res.status(500).json({ message: 'Gagal memuat daftar pengguna.' });
  }
});

// POST /api/users (REQ-ADM-3: validasi anti-duplikat NIM/NIDN & email)
router.post('/', async (req, res) => {
  const { nomor_induk, nama_lengkap, email, password, role, prodi, is_active = true } = req.body || {};

  if (!nomor_induk || !nama_lengkap || !email || !password || !role) {
    return res.status(400).json({ message: 'Seluruh kolom wajib harus diisi.' });
  }

  try {
    const passwordHash = await bcrypt.hash(password, 10);
    const { rows } = await pool.query(
      `INSERT INTO users (nomor_induk, nama_lengkap, email, password_hash, role, prodi, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id_user, nomor_induk, nama_lengkap, email, role, prodi, is_active, created_at, updated_at`,
      [nomor_induk.trim(), nama_lengkap.trim(), email.trim(), passwordHash, role, prodi || 'Teknologi Informasi', is_active]
    );
    const created = rows[0];
    return res.status(201).json({ ...created, id_user: String(created.id_user) });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ message: 'NIM/NIDN atau Email sudah terdaftar.' });
    }
    console.error('Create user error:', err);
    return res.status(500).json({ message: 'Gagal menambahkan pengguna baru.' });
  }
});

// PUT /api/users/:id (REQ-ADM-4)
router.put('/:id', async (req, res) => {
  const { id } = req.params;
  const { nomor_induk, nama_lengkap, email, role, prodi, is_active } = req.body || {};

  try {
    const { rows } = await pool.query(
      `UPDATE users
       SET nomor_induk = $1, nama_lengkap = $2, email = $3, role = $4, prodi = $5, is_active = $6
       WHERE id_user = $7
       RETURNING id_user, nomor_induk, nama_lengkap, email, role, prodi, is_active, created_at, updated_at`,
      [nomor_induk.trim(), nama_lengkap.trim(), email.trim(), role, prodi || 'Teknologi Informasi', is_active, id]
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Pengguna tidak ditemukan.' });
    }
    const updated = rows[0];
    return res.json({ ...updated, id_user: String(updated.id_user) });
  } catch (err) {
    if (err.code === '23505') {
      return res.status(409).json({ message: 'NIM/NIDN atau Email sudah digunakan akun lain.' });
    }
    console.error('Update user error:', err);
    return res.status(500).json({ message: 'Gagal memperbarui data pengguna.' });
  }
});

// POST /api/users/:id/reset-password (REQ-ADM-4)
router.post('/:id/reset-password', async (req, res) => {
  const { id } = req.params;
  const { new_password } = req.body || {};

  if (!new_password || new_password.length < 6) {
    return res.status(400).json({ message: 'Kata sandi baru minimal 6 karakter.' });
  }

  try {
    const passwordHash = await bcrypt.hash(new_password, 10);
    const result = await pool.query(
      'UPDATE users SET password_hash = $1 WHERE id_user = $2',
      [passwordHash, id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Pengguna tidak ditemukan.' });
    }
    return res.json({ message: 'Kata sandi pengguna berhasil direset.' });
  } catch (err) {
    console.error('Reset password error:', err);
    return res.status(500).json({ message: 'Gagal mereset kata sandi.' });
  }
});

// DELETE /api/users/:id (REQ-ADM-5: cegah hapus akun admin sendiri)
router.delete('/:id', async (req, res) => {
  const { id } = req.params;

  if (String(req.user.id_user) === String(id)) {
    return res.status(400).json({ message: 'Admin tidak dapat menghapus akunnya sendiri yang sedang aktif.' });
  }

  try {
    const result = await pool.query('DELETE FROM users WHERE id_user = $1', [id]);
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Pengguna tidak ditemukan.' });
    }
    return res.status(204).send();
  } catch (err) {
    console.error('Delete user error:', err);
    return res.status(500).json({ message: 'Gagal menghapus pengguna.' });
  }
});

module.exports = router;
