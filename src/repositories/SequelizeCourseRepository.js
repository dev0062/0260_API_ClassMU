const { toCourseEntity } = require('../domain/entities/CourseEntity');

/**
 * Implementasi CourseRepository berbasis Sequelize ORM untuk tabel `mata_kuliah` & `krs`.
 */
class SequelizeCourseRepository {
  constructor({ MataKuliah, Krs, User }) {
    this.MataKuliah = MataKuliah;
    this.Krs = Krs;
    this.User = User;
  }

  async findByDosen(dosenId) {
    const rows = await this.MataKuliah.findAll({
      where: { id_dosen: dosenId },
      include: [
        {
          model: this.User,
          as: 'dosen',
          attributes: ['nama_lengkap'],
          required: true,
        },
      ],
      order: [['kode_mk', 'ASC']],
    });

    return rows.map((row) => {
      const plain = row.get({ plain: true });
      return toCourseEntity({
        ...plain,
        nama_dosen: plain.dosen?.nama_lengkap || '',
      });
    });
  }

  async findByMahasiswaKrs(mahasiswaId) {
    const rows = await this.Krs.findAll({
      where: { id_mahasiswa: mahasiswaId },
      include: [
        {
          model: this.MataKuliah,
          as: 'mataKuliah',
          required: true,
          include: [
            {
              model: this.User,
              as: 'dosen',
              attributes: ['nama_lengkap'],
              required: true,
            },
          ],
        },
      ],
      order: [[{ model: this.MataKuliah, as: 'mataKuliah' }, 'kode_mk', 'ASC']],
    });

    return rows.map((row) => {
      const plain = row.get({ plain: true });
      return toCourseEntity({
        ...plain.mataKuliah,
        nama_dosen: plain.mataKuliah?.dosen?.nama_lengkap || '',
        semester: plain.semester,
      });
    });
  }

  async findOwnedByDosen(courseId, dosenId) {
    const row = await this.MataKuliah.findOne({
      where: { id_mk: courseId, id_dosen: dosenId },
      attributes: ['id_mk', 'kode_mk', 'nama_mk', 'kelas', 'id_dosen'],
    });
    return row ? row.get({ plain: true }) : null;
  }
}

module.exports = SequelizeCourseRepository;
