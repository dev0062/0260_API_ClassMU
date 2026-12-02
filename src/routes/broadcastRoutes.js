const express = require('express');
const pool = require('../config/db');
const { authenticateToken, requireRole } = require('../middleware/auth');

const router = express.Router();
const ALLOWED_CATEGORIES = ['JADWAL', 'TUGAS', 'RUANGAN', 'UMUM'];

// GET /api/broadcasts (Hanya Mahasiswa & Dosen — Admin tidak punya akses sesuai SRS 2.5)
router.get('/', authenticateToken, requireRole('MAHASISWA', 'DOSEN'), async (req, res) => {
  try {
    if (req.user.role === 'DOSEN') {
      const { rows } = await pool.query(
        `SELECT p.id_pengumuman, p.id_mk, mk.kode_mk, mk.nama_mk, mk.kelas, p.id_dosen, u.nama_lengkap AS nama_dosen,
                p.judul, p.isi_pesan, p.kategori, p.created_at, p.updated_at
         FROM info_pengumuman p
         JOIN mata_kuliah mk ON mk.id_mk = p.id_mk
         JOIN users u ON u.id_user = p.id_dosen
         WHERE p.id_dosen = $1
         ORDER BY p.created_at DESC
         LIMIT 50`,
        [req.user.id_user]
      );
      return res.json(rows.map(mapBroadcast));
    }

    const { rows } = await pool.query(
      `SELECT p.id_pengumuman, p.id_mk, mk.kode_mk, mk.nama_mk, mk.kelas, p.id_dosen, u.nama_lengkap AS nama_dosen,
              p.judul, p.isi_pesan, p.kategori, p.created_at, p.updated_at
       FROM info_pengumuman p
       JOIN mata_kuliah mk ON mk.id_mk = p.id_mk
       JOIN users u ON u.id_user = p.id_dosen
       JOIN krs k ON k.id_mk = p.id_mk AND k.id_mahasiswa = $1
       ORDER BY p.created_at DESC
       LIMIT 50`,
      [req.user.id_user]
    );
    return res.json(rows.map(mapBroadcast));
  } catch (err) {
    console.error('Get broadcasts error:', err);
    return res.status(500).json({ message: 'Gagal memuat daftar pengumuman.' });
  }
});

// POST /api/broadcasts (Khusus DOSEN untuk mata kuliah yang diampu: REQ-DSN-1..4)
router.post('/', authenticateToken, requireRole('DOSEN'), async (req, res) => {
  const { id_mk, kategori = 'UMUM', judul, isi_pesan } = req.body || {};

  if (!id_mk || !judul || !isi_pesan) {
    return res.status(400).json({ message: 'Mata kuliah, judul, dan isi pesan wajib diisi.' });
  }
  if (judul.trim().length > 100 || isi_pesan.trim().length > 1000) {
    return res.status(400).json({ message: 'Judul maksimal 100 karakter dan isi maksimal 1.000 karakter.' });
  }
  if (!ALLOWED_CATEGORIES.includes(kategori)) {
    return res.status(400).json({ message: 'Kategori tidak valid.' });
  }

  try {
    const mkCheck = await pool.query(
      'SELECT id_mk, kode_mk, nama_mk, kelas FROM mata_kuliah WHERE id_mk = $1 AND id_dosen = $2',
      [id_mk, req.user.id_user]
    );
    if (mkCheck.rows.length === 0) {
      return res.status(403).json({ message: 'Anda tidak mengampu mata kuliah tersebut.' });
    }

    const { rows } = await pool.query(
      `INSERT INTO info_pengumuman (id_mk, id_dosen, judul, isi_pesan, kategori)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id_pengumuman, id_mk, id_dosen, judul, isi_pesan, kategori, created_at, updated_at`,
      [id_mk, req.user.id_user, judul.trim(), isi_pesan.trim(), kategori]
    );

    const inserted = rows[0];
    const mk = mkCheck.rows[0];
    return res.status(201).json(
      mapBroadcast({
        ...inserted,
        kode_mk: mk.kode_mk,
        nama_mk: mk.nama_mk,
        kelas: mk.kelas,
      })
    );
  } catch (err) {
    console.error('Create broadcast error:', err);
    return res.status(500).json({ message: 'Gagal membuat pesan broadcast.' });
  }
});

// PUT /api/broadcasts/:id (REQ-DSN-5: Edit broadcast + catat updated_at)
router.put('/:id', authenticateToken, requireRole('DOSEN'), async (req, res) => {
  const { id } = req.params;
  const { id_mk, kategori = 'UMUM', judul, isi_pesan } = req.body || {};

  if (!judul || !isi_pesan || judul.trim().length > 100 || isi_pesan.trim().length > 1000) {
    return res.status(400).json({ message: 'Judul (maks 100) dan isi pesan (maks 1.000) harus valid.' });
  }

  try {
    const { rows } = await pool.query(
      `UPDATE info_pengumuman
       SET id_mk = COALESCE($1, id_mk), kategori = $2, judul = $3, isi_pesan = $4, updated_at = NOW()
       WHERE id_pengumuman = $5 AND id_dosen = $6
       RETURNING id_pengumuman, id_mk, id_dosen, judul, isi_pesan, kategori, created_at, updated_at`,
      [id_mk || null, kategori, judul.trim(), isi_pesan.trim(), id, req.user.id_user]
    );
    if (rows.length === 0) {
      return res.status(404).json({ message: 'Pesan broadcast tidak ditemukan.' });
    }
    return res.json(mapBroadcast(rows[0]));
  } catch (err) {
    console.error('Update broadcast error:', err);
    return res.status(500).json({ message: 'Gagal memperbarui pesan broadcast.' });
  }
});

// DELETE /api/broadcasts/:id (REQ-DSN-5)
router.delete('/:id', authenticateToken, requireRole('DOSEN'), async (req, res) => {
  const { id } = req.params;
  try {
    const result = await pool.query(
      'DELETE FROM info_pengumuman WHERE id_pengumuman = $1 AND id_dosen = $2',
      [id, req.user.id_user]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ message: 'Pesan broadcast tidak ditemukan.' });
    }
    return res.status(204).send();
  } catch (err) {
    console.error('Delete broadcast error:', err);
    return res.status(500).json({ message: 'Gagal menghapus pesan broadcast.' });
  }
});

// POST /api/broadcasts/:id/read (Tabel DetailBroadcast: REQ-MHS-2)
router.post('/:id/read', authenticateToken, requireRole('MAHASISWA'), async (req, res) => {
  const { id } = req.params;
  try {
    await pool.query(
      `INSERT INTO detail_broadcast (id_pengumuman, id_mahasiswa, is_read, read_at)
       VALUES ($1, $2, TRUE, NOW())
       ON CONFLICT (id_pengumuman, id_mahasiswa)
       DO UPDATE SET is_read = TRUE, read_at = COALESCE(detail_broadcast.read_at, NOW())`,
      [id, req.user.id_user]
    );
    return res.status(204).send();
  } catch (err) {
    console.error('Mark read error:', err);
    return res.status(500).json({ message: 'Gagal memperbarui status baca.' });
  }
});

function mapBroadcast(row) {
  return {
    id_pengumuman: String(row.id_pengumuman),
    id_mk: String(row.id_mk),
    kode_mk: row.kode_mk || '',
    nama_mk: row.nama_mk || '',
    kelas: row.kelas || '',
    id_dosen: String(row.id_dosen),
    nama_dosen: row.nama_dosen || '',
    judul: row.judul,
    isi_pesan: row.isi_pesan,
    kategori: row.kategori,
    created_at: row.created_at,
    updated_at: row.updated_at || null,
  };
}

module.exports = router;
