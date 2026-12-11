const { toBroadcastEntity } = require('../../domain/entities/BroadcastEntity');

/**
 * Implementasi Repository PostgreSQL untuk Tabel `info_pengumuman` dan `detail_broadcast`.
 */
class PgBroadcastRepository {
  constructor(pool) {
    this.pool = pool;
  }

  async findByDosen(dosenId, limit = 50) {
    const { rows } = await this.pool.query(
      `SELECT p.id_pengumuman, p.id_mk, mk.kode_mk, mk.nama_mk, mk.kelas, p.id_dosen, u.nama_lengkap AS nama_dosen,
              p.judul, p.isi_pesan, p.kategori, p.created_at, p.updated_at
       FROM info_pengumuman p
       JOIN mata_kuliah mk ON mk.id_mk = p.id_mk
       JOIN users u ON u.id_user = p.id_dosen
       WHERE p.id_dosen = $1
       ORDER BY p.created_at DESC
       LIMIT $2`,
      [dosenId, limit]
    );
    return rows.map(toBroadcastEntity);
  }

  async findByMahasiswaKrs(mahasiswaId, limit = 50) {
    const { rows } = await this.pool.query(
      `SELECT p.id_pengumuman, p.id_mk, mk.kode_mk, mk.nama_mk, mk.kelas, p.id_dosen, u.nama_lengkap AS nama_dosen,
              p.judul, p.isi_pesan, p.kategori, p.created_at, p.updated_at
       FROM info_pengumuman p
       JOIN mata_kuliah mk ON mk.id_mk = p.id_mk
       JOIN users u ON u.id_user = p.id_dosen
       JOIN krs k ON k.id_mk = p.id_mk AND k.id_mahasiswa = $1
       ORDER BY p.created_at DESC
       LIMIT $2`,
      [mahasiswaId, limit]
    );
    return rows.map(toBroadcastEntity);
  }

  async create({ id_mk, id_dosen, judul, isi_pesan, kategori, courseMeta }) {
    const { rows } = await this.pool.query(
      `INSERT INTO info_pengumuman (id_mk, id_dosen, judul, isi_pesan, kategori)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id_pengumuman, id_mk, id_dosen, judul, isi_pesan, kategori, created_at, updated_at`,
      [id_mk, id_dosen, judul, isi_pesan, kategori]
    );
    return toBroadcastEntity({
      ...rows[0],
      kode_mk: courseMeta?.kode_mk || '',
      nama_mk: courseMeta?.nama_mk || '',
      kelas: courseMeta?.kelas || '',
    });
  }

  async updateByOwner(id, dosenId, { id_mk, kategori, judul, isi_pesan }) {
    const { rows } = await this.pool.query(
      `UPDATE info_pengumuman
       SET id_mk = COALESCE($1, id_mk), kategori = $2, judul = $3, isi_pesan = $4, updated_at = NOW()
       WHERE id_pengumuman = $5 AND id_dosen = $6
       RETURNING id_pengumuman, id_mk, id_dosen, judul, isi_pesan, kategori, created_at, updated_at`,
      [id_mk || null, kategori, judul, isi_pesan, id, dosenId]
    );
    return rows[0] ? toBroadcastEntity(rows[0]) : null;
  }

  async deleteByOwner(id, dosenId) {
    const result = await this.pool.query(
      'DELETE FROM info_pengumuman WHERE id_pengumuman = $1 AND id_dosen = $2',
      [id, dosenId]
    );
    return result.rowCount > 0;
  }

  async markRead(broadcastId, mahasiswaId) {
    await this.pool.query(
      `INSERT INTO detail_broadcast (id_pengumuman, id_mahasiswa, is_read, read_at)
       VALUES ($1, $2, TRUE, NOW())
       ON CONFLICT (id_pengumuman, id_mahasiswa)
       DO UPDATE SET is_read = TRUE, read_at = COALESCE(detail_broadcast.read_at, NOW())`,
      [broadcastId, mahasiswaId]
    );
  }
}

module.exports = PgBroadcastRepository;
