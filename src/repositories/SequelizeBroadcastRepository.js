const { Op } = require('sequelize');
const { toBroadcastEntity } = require('../domain/entities/BroadcastEntity');
const { USER_ROLES } = require('../domain/constants/srsRules');

/**
 * Implementasi BroadcastRepository berbasis Sequelize ORM untuk tabel `info_pengumuman` & `detail_broadcast`.
 */
class SequelizeBroadcastRepository {
  constructor({ InfoPengumuman, DetailBroadcast, MataKuliah, Krs, User }) {
    this.InfoPengumuman = InfoPengumuman;
    this.DetailBroadcast = DetailBroadcast;
    this.MataKuliah = MataKuliah;
    this.Krs = Krs;
    this.User = User;
  }

  _buildFilterWhere({ id_mk = null, kategori = null, search = '' } = {}) {
    const where = {};
    if (id_mk) {
      where.id_mk = id_mk;
    }
    if (kategori) {
      where.kategori = kategori;
    }
    if (search && search.trim()) {
      const pattern = `%${search.trim()}%`;
      where[Op.or] = [
        { judul: { [Op.iLike]: pattern } },
        { isi_pesan: { [Op.iLike]: pattern } },
      ];
    }
    return where;
  }

  _mapBroadcastRow(plain, { withReadStatus = false } = {}) {
    const readDetail = Array.isArray(plain.readDetails) ? plain.readDetails[0] : null;
    return toBroadcastEntity({
      ...plain,
      kode_mk: plain.mataKuliah?.kode_mk || '',
      nama_mk: plain.mataKuliah?.nama_mk || '',
      kelas: plain.mataKuliah?.kelas || '',
      nama_dosen: plain.dosen?.nama_lengkap || '',
      ...(withReadStatus
        ? {
            is_read: Boolean(readDetail?.is_read),
            read_at: readDetail?.read_at || null,
          }
        : {}),
    });
  }

  async findByDosen(dosenId, { search = '', id_mk = null, kategori = null, limit = 20, offset = 0 } = {}) {
    const where = {
      id_dosen: dosenId,
      ...this._buildFilterWhere({ id_mk, kategori, search }),
    };

    const rows = await this.InfoPengumuman.findAll({
      where,
      include: [
        { model: this.MataKuliah, as: 'mataKuliah', attributes: ['kode_mk', 'nama_mk', 'kelas'], required: true },
        { model: this.User, as: 'dosen', attributes: ['nama_lengkap'], required: true },
      ],
      order: [['created_at', 'DESC']],
      limit,
      offset,
    });

    return rows.map((row) => this._mapBroadcastRow(row.get({ plain: true })));
  }

  async findByMahasiswaKrs(mahasiswaId, { search = '', id_mk = null, kategori = null, limit = 20, offset = 0 } = {}) {
    const krsRows = await this.Krs.findAll({
      where: { id_mahasiswa: mahasiswaId },
      attributes: ['id_mk'],
    });
    const enrolledCourseIds = krsRows.map((entry) => entry.id_mk);
    if (enrolledCourseIds.length === 0) {
      return [];
    }

    const baseWhere = this._buildFilterWhere({ id_mk, kategori, search });
    if (id_mk && !enrolledCourseIds.includes(Number(id_mk))) {
      return [];
    }

    const where = {
      ...baseWhere,
      id_mk: id_mk ? id_mk : { [Op.in]: enrolledCourseIds },
    };

    const rows = await this.InfoPengumuman.findAll({
      where,
      include: [
        { model: this.MataKuliah, as: 'mataKuliah', attributes: ['kode_mk', 'nama_mk', 'kelas'], required: true },
        { model: this.User, as: 'dosen', attributes: ['nama_lengkap'], required: true },
        {
          model: this.DetailBroadcast,
          as: 'readDetails',
          where: { id_mahasiswa: mahasiswaId },
          attributes: ['is_read', 'read_at'],
          required: false,
        },
      ],
      order: [['created_at', 'DESC']],
      limit,
      offset,
    });

    return rows.map((row) => this._mapBroadcastRow(row.get({ plain: true }), { withReadStatus: true }));
  }

  async findByIdForRole(broadcastId, actor) {
    if (actor.role === USER_ROLES.DOSEN) {
      const row = await this.InfoPengumuman.findOne({
        where: { id_pengumuman: broadcastId, id_dosen: actor.id_user },
        include: [
          { model: this.MataKuliah, as: 'mataKuliah', attributes: ['kode_mk', 'nama_mk', 'kelas'], required: true },
          { model: this.User, as: 'dosen', attributes: ['nama_lengkap'], required: true },
        ],
      });
      return row ? this._mapBroadcastRow(row.get({ plain: true })) : null;
    }

    const krsRows = await this.Krs.findAll({
      where: { id_mahasiswa: actor.id_user },
      attributes: ['id_mk'],
    });
    const enrolledCourseIds = krsRows.map((entry) => entry.id_mk);
    if (enrolledCourseIds.length === 0) {
      return null;
    }

    const row = await this.InfoPengumuman.findOne({
      where: {
        id_pengumuman: broadcastId,
        id_mk: { [Op.in]: enrolledCourseIds },
      },
      include: [
        { model: this.MataKuliah, as: 'mataKuliah', attributes: ['kode_mk', 'nama_mk', 'kelas'], required: true },
        { model: this.User, as: 'dosen', attributes: ['nama_lengkap'], required: true },
        {
          model: this.DetailBroadcast,
          as: 'readDetails',
          where: { id_mahasiswa: actor.id_user },
          attributes: ['is_read', 'read_at'],
          required: false,
        },
      ],
    });
    return row ? this._mapBroadcastRow(row.get({ plain: true }), { withReadStatus: true }) : null;
  }

  async create({ id_mk, id_dosen, judul, isi_pesan, kategori, courseMeta }) {
    const created = await this.InfoPengumuman.create({
      id_mk,
      id_dosen,
      judul,
      isi_pesan,
      kategori,
      created_at: new Date(),
      updated_at: null,
    });
    return toBroadcastEntity({
      ...created.get({ plain: true }),
      kode_mk: courseMeta?.kode_mk || '',
      nama_mk: courseMeta?.nama_mk || '',
      kelas: courseMeta?.kelas || '',
    });
  }

  async updateByOwner(id, dosenId, { id_mk, kategori, judul, isi_pesan }) {
    const row = await this.InfoPengumuman.findOne({
      where: { id_pengumuman: id, id_dosen: dosenId },
    });
    if (!row) return null;

    await row.update({
      ...(id_mk ? { id_mk } : {}),
      kategori,
      judul,
      isi_pesan,
      updated_at: new Date(),
    });
    return toBroadcastEntity(row.get({ plain: true }));
  }

  async deleteByOwner(id, dosenId) {
    const deletedCount = await this.InfoPengumuman.destroy({
      where: { id_pengumuman: id, id_dosen: dosenId },
    });
    return deletedCount > 0;
  }

  async markRead(broadcastId, mahasiswaId) {
    const existing = await this.DetailBroadcast.findOne({
      where: { id_pengumuman: broadcastId, id_mahasiswa: mahasiswaId },
    });
    if (existing) {
      await existing.update({
        is_read: true,
        read_at: existing.read_at || new Date(),
      });
      return;
    }

    await this.DetailBroadcast.create({
      id_pengumuman: broadcastId,
      id_mahasiswa: mahasiswaId,
      is_read: true,
      read_at: new Date(),
    });
  }
}

module.exports = SequelizeBroadcastRepository;
