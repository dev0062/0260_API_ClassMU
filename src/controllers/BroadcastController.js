const { Op } = require('sequelize');
const AppError = require('../utils/AppError');
const { USER_ROLES, ALLOWED_CATEGORIES } = require('../utils/srsRules');
const { assertValidBroadcastPayload, normalizePagination } = require('../utils/srsValidators');
const { toBroadcastDto } = require('../utils/dtoMapper');

/**
 * Controller Pengumuman Broadcast (Model: InfoBroadcast, Dosen, MataKuliah, Krs).
 */
class BroadcastController {
  constructor({ models, notificationService = null }) {
    this.models = models;
    this.notificationService = notificationService;
    this.list = this.list.bind(this);
    this.detail = this.detail.bind(this);
    this.create = this.create.bind(this);
    this.update = this.update.bind(this);
    this.remove = this.remove.bind(this);
    this.markRead = this.markRead.bind(this);
  }

  _buildFilterWhere({ id_mk = null, kategori = null, search = '' } = {}) {
    const where = {};
    if (id_mk) {
      where.mkid = id_mk;
    }
    if (kategori) {
      where.kategori = kategori;
    }
    if (search && String(search).trim()) {
      const pattern = `%${String(search).trim()}%`;
      where[Op.or] = [
        { judul: { [Op.iLike]: pattern } },
        { isi_pesan: { [Op.iLike]: pattern } },
      ];
    }
    return where;
  }

  _broadcastIncludes() {
    const { MataKuliah, Dosen } = this.models;
    return [
      { model: MataKuliah, as: 'mataKuliah', attributes: ['mkid', 'kodemk', 'namamk', 'kelas'], required: true },
      { model: Dosen, as: 'dosen', attributes: ['dosenid', 'userid', 'namadosen'], required: true },
    ];
  }

  async list(req, res, next) {
    try {
      const actor = req.user;
      const { search = '', id_mk = null, kategori = null, page, limit } = req.query || {};
      if (kategori && !ALLOWED_CATEGORIES.includes(kategori)) {
        throw new AppError(400, 'Filter kategori tidak valid.');
      }

      const pagination = normalizePagination({ page, limit });
      const filterWhere = this._buildFilterWhere({ id_mk, kategori, search });

      if (actor.role === USER_ROLES.DOSEN) {
        const dosen = await this.models.Dosen.findOne({ where: { userid: actor.id_user } });
        if (!dosen) return res.json([]);

        const rows = await this.models.InfoBroadcast.findAll({
          where: { dosenid: dosen.dosenid, ...filterWhere },
          include: this._broadcastIncludes(),
          order: [['created_at', 'DESC']],
          limit: pagination.limit,
          offset: pagination.offset,
        });
        return res.json(rows.map(toBroadcastDto));
      }

      if (actor.role === USER_ROLES.MAHASISWA) {
        const krsRows = await this.models.Krs.findAll({
          where: { userid: actor.id_user },
          attributes: ['mkid'],
        });
        const enrolledMkIds = krsRows.map((entry) => entry.mkid);
        if (enrolledMkIds.length === 0) return res.json([]);
        if (id_mk && !enrolledMkIds.includes(Number(id_mk))) return res.json([]);

        const rows = await this.models.InfoBroadcast.findAll({
          where: {
            ...filterWhere,
            mkid: id_mk ? id_mk : { [Op.in]: enrolledMkIds },
          },
          include: this._broadcastIncludes(),
          order: [['created_at', 'DESC']],
          limit: pagination.limit,
          offset: pagination.offset,
        });
        return res.json(rows.map(toBroadcastDto));
      }

      throw new AppError(403, 'Admin tidak memiliki akses ke modul broadcast perkuliahan.');
    } catch (err) {
      return next(err);
    }
  }

  async detail(req, res, next) {
    try {
      const actor = req.user;
      const broadcastId = req.params.id;
      if (actor.role !== USER_ROLES.DOSEN && actor.role !== USER_ROLES.MAHASISWA) {
        throw new AppError(403, 'Admin tidak memiliki akses ke detail broadcast perkuliahan.');
      }

      if (actor.role === USER_ROLES.DOSEN) {
        const dosen = await this.models.Dosen.findOne({ where: { userid: actor.id_user } });
        if (!dosen) throw new AppError(404, 'Pesan broadcast tidak ditemukan.');

        const row = await this.models.InfoBroadcast.findOne({
          where: { broadcastid: broadcastId, dosenid: dosen.dosenid },
          include: this._broadcastIncludes(),
        });
        if (!row) throw new AppError(404, 'Pesan broadcast tidak ditemukan.');
        return res.json(toBroadcastDto(row));
      }

      const krsRows = await this.models.Krs.findAll({
        where: { userid: actor.id_user },
        attributes: ['mkid'],
      });
      const enrolledMkIds = krsRows.map((entry) => entry.mkid);
      if (enrolledMkIds.length === 0) {
        throw new AppError(404, 'Pesan broadcast tidak ditemukan.');
      }

      const row = await this.models.InfoBroadcast.findOne({
        where: { broadcastid: broadcastId, mkid: { [Op.in]: enrolledMkIds } },
        include: this._broadcastIncludes(),
      });
      if (!row) throw new AppError(404, 'Pesan broadcast tidak ditemukan.');
      return res.json(toBroadcastDto(row));
    } catch (err) {
      return next(err);
    }
  }

  async create(req, res, next) {
    try {
      const actor = req.user;
      if (actor.role !== USER_ROLES.DOSEN) {
        throw new AppError(403, 'Hanya Dosen yang dapat mengirim pesan broadcast.');
      }

      const { id_mk, kategori = 'UMUM', judul, isi_pesan } = req.body || {};
      if (!id_mk) {
        throw new AppError(400, 'Mata kuliah wajib dipilih.');
      }
      const validated = assertValidBroadcastPayload({ judul, isi_pesan, kategori });

      const [dosen, ownedCourse] = await Promise.all([
        this.models.Dosen.findOne({ where: { userid: actor.id_user } }),
        this.models.MataKuliah.findOne({ where: { mkid: id_mk, userid: actor.id_user } }),
      ]);
      if (!dosen || !ownedCourse) {
        throw new AppError(403, 'Anda tidak mengampu mata kuliah tersebut.');
      }

      const created = await this.models.InfoBroadcast.create({
        dosenid: dosen.dosenid,
        mkid: ownedCourse.mkid,
        judul: validated.judul,
        isi_pesan: validated.isi_pesan,
        kategori: validated.kategori,
        updated_at: null,
      });

      const dto = toBroadcastDto({
        ...created.get({ plain: true }),
        mataKuliah: ownedCourse.get({ plain: true }),
        dosen: dosen.get({ plain: true }),
      });

      if (this.notificationService) {
        await this.notificationService.sendCourseBroadcastNotification(dto);
      }

      return res.status(201).json(dto);
    } catch (err) {
      return next(err);
    }
  }

  async update(req, res, next) {
    try {
      const actor = req.user;
      if (actor.role !== USER_ROLES.DOSEN) {
        throw new AppError(403, 'Hanya Dosen yang dapat mengedit pesan broadcast.');
      }

      const { id_mk, kategori = 'UMUM', judul, isi_pesan } = req.body || {};
      const validated = assertValidBroadcastPayload({ judul, isi_pesan, kategori });

      const dosen = await this.models.Dosen.findOne({ where: { userid: actor.id_user } });
      if (!dosen) throw new AppError(404, 'Pesan broadcast tidak ditemukan.');

      const existing = await this.models.InfoBroadcast.findOne({
        where: { broadcastid: req.params.id, dosenid: dosen.dosenid },
      });
      if (!existing) throw new AppError(404, 'Pesan broadcast tidak ditemukan.');

      if (id_mk && Number(id_mk) !== Number(existing.mkid)) {
        const ownedCourse = await this.models.MataKuliah.findOne({
          where: { mkid: id_mk, userid: actor.id_user },
        });
        if (!ownedCourse) {
          throw new AppError(403, 'Anda tidak mengampu mata kuliah tersebut.');
        }
      }

      const timestampValue = this.models.sequelize?.literal
        ? this.models.sequelize.literal('CURRENT_TIMESTAMP')
        : new Date();

      await existing.update({
        ...(id_mk ? { mkid: id_mk } : {}),
        kategori: validated.kategori,
        judul: validated.judul,
        isi_pesan: validated.isi_pesan,
        updated_at: timestampValue,
      });

      const refreshed = await this.models.InfoBroadcast.findByPk(existing.broadcastid, {
        include: this._broadcastIncludes(),
      });
      return res.json(toBroadcastDto(refreshed));
    } catch (err) {
      return next(err);
    }
  }

  async remove(req, res, next) {
    try {
      const actor = req.user;
      if (actor.role !== USER_ROLES.DOSEN) {
        throw new AppError(403, 'Hanya Dosen yang dapat menghapus pesan broadcast.');
      }

      const dosen = await this.models.Dosen.findOne({ where: { userid: actor.id_user } });
      if (!dosen) throw new AppError(404, 'Pesan broadcast tidak ditemukan.');

      const deleted = await this.models.InfoBroadcast.destroy({
        where: { broadcastid: req.params.id, dosenid: dosen.dosenid },
      });
      if (!deleted) throw new AppError(404, 'Pesan broadcast tidak ditemukan.');

      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  }

  async markRead(req, res, next) {
    try {
      if (req.user.role !== USER_ROLES.MAHASISWA) {
        throw new AppError(403, 'Hanya Mahasiswa yang dapat mencatat status baca pengumuman.');
      }
      const krsRows = await this.models.Krs.findAll({
        where: { userid: req.user.id_user },
        attributes: ['mkid'],
      });
      const enrolledMkIds = krsRows.map((entry) => entry.mkid);
      const exists = enrolledMkIds.length > 0
        ? await this.models.InfoBroadcast.findOne({
            where: {
              broadcastid: req.params.id,
              mkid: { [Op.in]: enrolledMkIds },
            },
            attributes: ['broadcastid'],
          })
        : null;
      if (!exists) {
        throw new AppError(404, 'Pesan broadcast tidak ditemukan.');
      }
      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  }
}

module.exports = BroadcastController;
