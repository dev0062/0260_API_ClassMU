const { toBroadcastEntity } = require('../../domain/entities/BroadcastEntity');
const { USER_ROLES } = require('../../domain/constants/srsRules');

/**
 * Implementasi Repository PostgreSQL untuk Tabel `info_pengumuman` dan `detail_broadcast`.
 * Mendukung filter mata kuliah/kategori/pencarian (REQ-MHS-3), status baca (REQ-MHS-2),
 * detail pengumuman (REQ-MHS-4), dan pagination maks 20 item (SRS 5.1).
 */
class PgBroadcastRepository {
  constructor(pool) {
    this.pool = pool;
  }

  async findByDosen(dosenId, { search = '', id_mk = null, kategori = null, limit = 20, offset = 0 } = {}) {
    const params = [dosenId];
    const filters = ['p.id_dosen = $1'];

    if (id_mk) {
      params.push(id_mk);
      filters.push(`p.id_mk = $${params.length}`);
    }
    if (kategori) {
      params.push(kategori);
      filters.push(`p.kategori = $${params.length}`);
    }
    if (search && search.trim()) {
      params.push(`%${search.trim()}%`);
      filters.push(`(LOWER(p.judul) LIKE LOWER($${params.length}) OR LOWER(p.isi_pesan) LIKE LOWER($${params.length}))`);
    }

    params.push(limit, offset);
    const { rows } = await this.pool.query(
      `SELECT p.id_pengumuman, p.id_mk, mk.kode_mk, mk.nama_mk, mk.kelas, p.id_dosen, u.nama_lengkap AS nama_dosen,
              p.judul, p.isi_pesan, p.kategori, p.created_at, p.updated_at
       FROM info_pengumuman p
       JOIN mata_kuliah mk ON mk.id_mk = p.id_mk
       JOIN users u ON u.id_user = p.id_dosen
       WHERE ${filters.join(' AND ')}
       ORDER BY p.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    return rows.map(toBroadcastEntity);
  }

  async findByMahasiswaKrs(mahasiswaId, { search = '', id_mk = null, kategori = null, limit = 20, offset = 0 } = {}) {
    const params = [mahasiswaId];
    const filters = [];

    if (id_mk) {
      params.push(id_mk);
      filters.push(`p.id_mk = $${params.length}`);
    }
    if (kategori) {
      params.push(kategori);
      filters.push(`p.kategori = $${params.length}`);
    }
    if (search && search.trim()) {
      params.push(`%${search.trim()}%`);
      filters.push(`(LOWER(p.judul) LIKE LOWER($${params.length}) OR LOWER(p.isi_pesan) LIKE LOWER($${params.length}))`);
    }

    const whereClause = filters.length > 0 ? `WHERE ${filters.join(' AND ')}` : '';
    params.push(limit, offset);
    const { rows } = await this.pool.query(
      `SELECT p.id_pengumuman, p.id_mk, mk.kode_mk, mk.nama_mk, mk.kelas, p.id_dosen, u.nama_lengkap AS nama_dosen,
              p.judul, p.isi_pesan, p.kategori, p.created_at, p.updated_at,
              COALESCE(db.is_read, FALSE) AS is_read, db.read_at
       FROM info_pengumuman p
       JOIN mata_kuliah mk ON mk.id_mk = p.id_mk
       JOIN users u ON u.id_user = p.id_dosen
       JOIN krs k ON k.id_mk = p.id_mk AND k.id_mahasiswa = $1
       LEFT JOIN detail_broadcast db ON db.id_pengumuman = p.id_pengumuman AND db.id_mahasiswa = $1
       ${whereClause}
       ORDER BY p.created_at DESC
       LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params
    );
    return rows.map(toBroadcastEntity);
  }

  async findByIdForRole(broadcastId, actor) {
    if (actor.role === USER_ROLES.DOSEN) {
      const { rows } = await this.pool.query(
        `SELECT p.id_pengumuman, p.id_mk, mk.kode_mk, mk.nama_mk, mk.kelas, p.id_dosen, u.nama_lengkap AS nama_dosen,
                p.judul, p.isi_pesan, p.kategori, p.created_at, p.updated_at
         FROM info_pengumuman p
         JOIN mata_kuliah mk ON mk.id_mk = p.id_mk
         JOIN users u ON u.id_user = p.id_dosen
         WHERE p.id_pengumuman = $1 AND p.id_dosen = $2
         LIMIT 1`,
        [broadcastId, actor.id_user]
      );
      return rows[0] ? toBroadcastEntity(rows[0]) : null;
    }

    const { rows } = await this.pool.query(
      `SELECT p.id_pengumuman, p.id_mk, mk.kode_mk, mk.nama_mk, mk.kelas, p.id_dosen, u.nama_lengkap AS nama_dosen,
              p.judul, p.isi_pesan, p.kategori, p.created_at, p.updated_at,
              COALESCE(db.is_read, FALSE) AS is_read, db.read_at
       FROM info_pengumuman p
       JOIN mata_kuliah mk ON mk.id_mk = p.id_mk
       JOIN users u ON u.id_user = p.id_dosen
       JOIN krs k ON k.id_mk = p.id_mk AND k.id_mahasiswa = $2
       LEFT JOIN detail_broadcast db ON db.id_pengumuman = p.id_pengumuman AND db.id_mahasiswa = $2
       WHERE p.id_pengumuman = $1
       LIMIT 1`,
      [broadcastId, actor.id_user]
    );
    return rows[0] ? toBroadcastEntity(rows[0]) : null;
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
