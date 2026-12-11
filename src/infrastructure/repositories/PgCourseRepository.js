const { toCourseEntity } = require('../../domain/entities/CourseEntity');

/**
 * Implementasi Repository PostgreSQL untuk Tabel `mata_kuliah` dan `krs`.
 */
class PgCourseRepository {
  constructor(pool) {
    this.pool = pool;
  }

  async findByDosen(dosenId) {
    const { rows } = await this.pool.query(
      `SELECT mk.id_mk, mk.kode_mk, mk.nama_mk, mk.kelas, mk.jadwal, mk.ruang, mk.id_dosen, u.nama_lengkap AS nama_dosen
       FROM mata_kuliah mk
       JOIN users u ON u.id_user = mk.id_dosen
       WHERE mk.id_dosen = $1
       ORDER BY mk.kode_mk ASC`,
      [dosenId]
    );
    return rows.map(toCourseEntity);
  }

  async findByMahasiswaKrs(mahasiswaId) {
    const { rows } = await this.pool.query(
      `SELECT mk.id_mk, mk.kode_mk, mk.nama_mk, mk.kelas, mk.jadwal, mk.ruang, mk.id_dosen, u.nama_lengkap AS nama_dosen, k.semester
       FROM krs k
       JOIN mata_kuliah mk ON mk.id_mk = k.id_mk
       JOIN users u ON u.id_user = mk.id_dosen
       WHERE k.id_mahasiswa = $1
       ORDER BY mk.kode_mk ASC`,
      [mahasiswaId]
    );
    return rows.map(toCourseEntity);
  }

  async findOwnedByDosen(courseId, dosenId) {
    const { rows } = await this.pool.query(
      'SELECT id_mk, kode_mk, nama_mk, kelas, id_dosen FROM mata_kuliah WHERE id_mk = $1 AND id_dosen = $2',
      [courseId, dosenId]
    );
    return rows[0] || null;
  }
}

module.exports = PgCourseRepository;
