const { Op } = require('sequelize');
const AppError = require('../utils/AppError');
const { USER_ROLES, resolveActiveSemesterKrsRows } = require('../utils/srsRules');
const { toCourseDto } = require('../utils/dtoMapper');

/**
 * Controller Mata Kuliah (CRUDS lengkap: Admin kelola MK; Dosen/Mahasiswa baca sesuai kelas/KRS).
 */
class CourseController {
  constructor({ models, realtimeHub = null }) {
    this.models = models;
    this.realtimeHub = realtimeHub;
    this.list = this.list.bind(this);
    this.detail = this.detail.bind(this);
    this.create = this.create.bind(this);
    this.update = this.update.bind(this);
    this.remove = this.remove.bind(this);
  }

  _dosenInclude() {
    const { User, Dosen } = this.models;
    return [
      {
        model: User,
        as: 'dosenUser',
        attributes: ['userid'],
        include: [{ model: Dosen, as: 'dosenProfile', attributes: ['namadosen'], required: false }],
        required: false,
      },
    ];
  }

  _validateCoursePayload({ kode_mk, nama_mk, kelas, id_dosen }) {
    const kodemk = String(kode_mk || '').trim();
    const namamk = String(nama_mk || '').trim();
    const cleanKelas = String(kelas || '').trim().toUpperCase();

    if (!kodemk || !namamk || !cleanKelas || !id_dosen) {
      throw new AppError(400, 'Kode MK, nama MK, kelas, dan dosen pengampu wajib diisi.');
    }
    if (kodemk.length > 20) throw new AppError(400, 'Kode MK maksimal 20 karakter.');
    if (namamk.length > 50) throw new AppError(400, 'Nama MK maksimal 50 karakter.');
    if (cleanKelas.length > 2) throw new AppError(400, 'Kelas maksimal 2 karakter (misal A, B).');

    return { kodemk, namamk, kelas: cleanKelas, userid: Number(id_dosen) };
  }

  async list(req, res, next) {
    try {
      const actor = req.user;
      const { search = '', kelas = '' } = req.query || {};
      const { MataKuliah, Krs } = this.models;

      const filterWhere = {};
      if (kelas && String(kelas).trim()) {
        filterWhere.kelas = { [Op.iLike]: String(kelas).trim() };
      }
      if (search && String(search).trim()) {
        const pattern = `%${String(search).trim()}%`;
        filterWhere[Op.or] = [
          { kodemk: { [Op.iLike]: pattern } },
          { namamk: { [Op.iLike]: pattern } },
        ];
      }

      if (actor.role === USER_ROLES.ADMIN) {
        const rows = await MataKuliah.findAll({
          where: filterWhere,
          include: this._dosenInclude(),
          order: [['kodemk', 'ASC']],
        });
        return res.json(rows.map((row) => toCourseDto(row)));
      }

      if (actor.role === USER_ROLES.DOSEN) {
        const rows = await MataKuliah.findAll({
          where: { userid: actor.id_user, ...filterWhere },
          include: this._dosenInclude(),
          order: [['kodemk', 'ASC']],
        });
        return res.json(rows.map((row) => toCourseDto(row)));
      }

      if (actor.role === USER_ROLES.MAHASISWA) {
        const krsRows = await Krs.findAll({
          where: { userid: actor.id_user },
          include: [
            {
              model: MataKuliah,
              as: 'mataKuliah',
              where: filterWhere,
              include: this._dosenInclude(),
              required: true,
            },
          ],
          order: [[{ model: MataKuliah, as: 'mataKuliah' }, 'kodemk', 'ASC']],
        });
        const activeKrsRows = resolveActiveSemesterKrsRows(
          krsRows,
          req.query?.semester || process.env.ACTIVE_SEMESTER
        );
        return res.json(activeKrsRows.map((entry) => toCourseDto(entry.mataKuliah, entry.semester)));
      }

      throw new AppError(403, 'Role tidak memiliki akses mata kuliah.');
    } catch (err) {
      return next(err);
    }
  }

  async detail(req, res, next) {
    try {
      const row = await this.models.MataKuliah.findByPk(req.params.id, {
        include: this._dosenInclude(),
      });
      if (!row) {
        throw new AppError(404, 'Mata kuliah tidak ditemukan.');
      }
      return res.json(toCourseDto(row));
    } catch (err) {
      return next(err);
    }
  }

  async create(req, res, next) {
    try {
      const payload = this._validateCoursePayload(req.body || {});
      const dosenUser = await this.models.User.findOne({
        where: { userid: payload.userid, status: 'dosen' },
      });
      if (!dosenUser) {
        throw new AppError(400, 'UserID pengampu harus merupakan akun berstatus Dosen.');
      }

      const created = await this.models.MataKuliah.create(payload);
      const full = await this.models.MataKuliah.findByPk(created.mkid, {
        include: this._dosenInclude(),
      });
      this.realtimeHub?.publish('course', { action: 'create', id_mk: String(created.mkid) });
      return res.status(201).json(toCourseDto(full));
    } catch (err) {
      return next(err);
    }
  }

  async update(req, res, next) {
    try {
      const existing = await this.models.MataKuliah.findByPk(req.params.id);
      if (!existing) {
        throw new AppError(404, 'Mata kuliah tidak ditemukan.');
      }

      const payload = this._validateCoursePayload({
        kode_mk: req.body?.kode_mk ?? existing.kodemk,
        nama_mk: req.body?.nama_mk ?? existing.namamk,
        kelas: req.body?.kelas ?? existing.kelas,
        id_dosen: req.body?.id_dosen ?? existing.userid,
      });

      const dosenUser = await this.models.User.findOne({
        where: { userid: payload.userid, status: 'dosen' },
      });
      if (!dosenUser) {
        throw new AppError(400, 'UserID pengampu harus merupakan akun berstatus Dosen.');
      }

      await existing.update(payload);
      const updated = await this.models.MataKuliah.findByPk(existing.mkid, {
        include: this._dosenInclude(),
      });
      this.realtimeHub?.publish('course', { action: 'update', id_mk: String(existing.mkid) });
      return res.json(toCourseDto(updated));
    } catch (err) {
      return next(err);
    }
  }

  async remove(req, res, next) {
    try {
      const deleted = await this.models.MataKuliah.destroy({
        where: { mkid: req.params.id },
      });
      if (!deleted) {
        throw new AppError(404, 'Mata kuliah tidak ditemukan.');
      }
      this.realtimeHub?.publish('course', { action: 'delete', id_mk: String(req.params.id) });
      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  }
}

module.exports = CourseController;
