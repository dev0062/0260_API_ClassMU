const express = require('express');
const pool = require('../config/db');
const { authenticateToken, requireRole } = require('../middleware/auth');

const router = express.Router();

// GET /api/courses (REQ-DSN-1 untuk Dosen, REQ-MHS-1 untuk Mahasiswa)
router.get('/', authenticateToken, requireRole('DOSEN', 'MAHASISWA'), async (req, res) => {
  try {
    if (req.user.role === 'DOSEN') {
      const { rows } = await pool.query(
        `SELECT mk.id_mk, mk.kode_mk, mk.nama_mk, mk.kelas, mk.jadwal, mk.ruang, mk.id_dosen, u.nama_lengkap AS nama_dosen
         FROM mata_kuliah mk
         JOIN users u ON u.id_user = mk.id_dosen
         WHERE mk.id_dosen = $1
         ORDER BY mk.kode_mk ASC`,
        [req.user.id_user]
      );
      return res.json(rows.map((c) => ({ ...c, id_mk: String(c.id_mk), id_dosen: String(c.id_dosen) })));
    }

    const { rows } = await pool.query(
      `SELECT mk.id_mk, mk.kode_mk, mk.nama_mk, mk.kelas, mk.jadwal, mk.ruang, mk.id_dosen, u.nama_lengkap AS nama_dosen, k.semester
       FROM krs k
       JOIN mata_kuliah mk ON mk.id_mk = k.id_mk
       JOIN users u ON u.id_user = mk.id_dosen
       WHERE k.id_mahasiswa = $1
       ORDER BY mk.kode_mk ASC`,
      [req.user.id_user]
    );
    return res.json(rows.map((c) => ({ ...c, id_mk: String(c.id_mk), id_dosen: String(c.id_dosen) })));
  } catch (err) {
    console.error('Get courses error:', err);
    return res.status(500).json({ message: 'Gagal memuat daftar mata kuliah.' });
  }
});

module.exports = router;
