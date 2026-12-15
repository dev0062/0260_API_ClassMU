const { Op } = require('sequelize');
const AppError = require('../utils/AppError');
const { USER_ROLES } = require('../utils/srsRules');
const { toKrsDto } = require('../utils/dtoMapper');

/**
 * Controller KRS Mahasiswa (CRUDS lengkap: Admin kelola semua KRS; Mahasiswa lihat/kelola KRS miliknya).
 */
class KrsController {
  constructor({ models, realtimeHub = null }) {
    this.models = models;
    this.realtimeHub = realtimeHub;
    this.list = this.list.bind(this);
    this.detail = this.detail.bind(this);
    this.create = this.create.bind(this);
    this.update = this.update.bind(this);
    this.remove = this.remove.bind(this);
  }

  _krsIncludes() {
    const { MataKuliah, User, Mahasiswa } = this.models;
    return [
      { model: MataKuliah, as: 'mataKuliah', attributes: ['mkid', 'kodemk', 'namamk', 'kelas', 'userid'], required: true },
      {
        model: User,
        as: 'mahasiswaUser',
        attributes: ['userid', 'username'],
        include: [{ model: Mahasiswa, as: 'mahasiswaProfile', attributes: ['nim', 'namamhs'], required: false }],
        required: false,
      },
    ];
  }

  async list(req, res, next) {
    try {
      const actor = req.user;
      const { search = '', semester = '', id_mk = null, id_mahasiswa = null } = req.query || {};
      const where = {};

      if (semester && String(semester).trim()) {
        where.semester = { [Op.iLike]: `%${String(semester).trim()}%` };
      }
      if (id_mk) {
        where.mkid = Number(id_mk);
      }

      if (actor.role === USER_ROLES.MAHASISWA) {
        where.userid = actor.id_user;
      } else if (actor.role === USER_ROLES.DOSEN) {
        const taught = await this.models.MataKuliah.findAll({
          where: { userid: actor.id_user },
          attributes: ['mkid'],
        });
        const taughtIds = taught.map((m) => m.mkid);
        if (taughtIds.length === 0) return res.json([]);
        where.mkid = id_mk && taughtIds.includes(Number(id_mk)) ? Number(id_mk) : { [Op.in]: taughtIds };
      } else if (id_mahasiswa) {
        where.userid = Number(id_mahasiswa);
      }

      const rows = await this.models.Krs.findAll({
        where,
        include: this._krsIncludes(),
        order: [['krsid', 'DESC']],
      });

      const keyword = String(search || '').trim().toLowerCase();
      const mapped = rows.map(toKrsDto).filter((item) => {
        if (!keyword) return true;
        return (
          item.kode_mk.toLowerCase().includes(keyword) ||
          item.nama_mk.toLowerCase().includes(keyword) ||
          item.nim.toLowerCase().includes(keyword) ||
          item.nama_mahasiswa.toLowerCase().includes(keyword) ||
          item.semester.toLowerCase().includes(keyword)
        );
      });

      return res.json(mapped);
    } catch (err) {
      return next(err);
    }
  }

  async detail(req, res, next) {
    try {
      const row = await this.models.Krs.findByPk(req.params.id, { include: this._krsIncludes() });
      if (!row) {
        throw new AppError(404, 'Data KRS tidak ditemukan.');
      }
      if (req.user.role === USER_ROLES.MAHASISWA && String(row.userid) !== String(req.user.id_user)) {
        throw new AppError(403, 'Anda tidak memiliki akses ke data KRS mahasiswa lain.');
      }
      return res.json(toKrsDto(row));
    } catch (err) {
      return next(err);
    }
  }

  async create(req, res, next) {
    try {
      const actor = req.user;
      const { id_mahasiswa, id_mk, semester } = req.body || {};
      const targetUserId = actor.role === USER_ROLES.MAHASISWA ? Number(actor.id_user) : Number(id_mahasiswa);
      const cleanSemester = String(semester || '').trim();

      if (!targetUserId || !id_mk || !cleanSemester) {
        throw new AppError(400, 'Mahasiswa, mata kuliah, dan semester wajib diisi.');
      }
      if (cleanSemester.length > 20) {
        throw new AppError(400, 'Semester maksimal 20 karakter.');
      }

      const [mhsUser, course] = await Promise.all([
        this.models.User.findOne({ where: { userid: targetUserId, status: 'mhs' } }),
        this.models.MataKuliah.findByPk(Number(id_mk)),
      ]);
      if (!mhsUser) throw new AppError(400, 'UserID KRS harus merupakan akun berstatus Mahasiswa.');
      if (!course) throw new AppError(404, 'Mata kuliah tidak ditemukan.');

      const created = await this.models.Krs.create({
        userid: targetUserId,
        mkid: course.mkid,
        semester: cleanSemester,
      });
      const full = await this.models.Krs.findByPk(created.krsid, { include: this._krsIncludes() });
      this.realtimeHub?.publish('krs', { action: 'create', id_krs: String(created.krsid) });
      return res.status(201).json(toKrsDto(full));
    } catch (err) {
      return next(err);
    }
  }

  async update(req, res, next) {
    try {
      const existing = await this.models.Krs.findByPk(req.params.id);
      if (!existing) {
        throw new AppError(404, 'Data KRS tidak ditemukan.');
      }
      if (req.user.role === USER_ROLES.MAHASISWA && String(existing.userid) !== String(req.user.id_user)) {
        throw new AppError(403, 'Anda tidak dapat mengubah KRS mahasiswa lain.');
      }

      const nextMkId = req.body?.id_mk ? Number(req.body.id_mk) : existing.mkid;
      const nextSemester = req.body?.semester !== undefined
        ? String(req.body.semester).trim()
        : existing.semester;

      if (!nextSemester || nextSemester.length > 20) {
        throw new AppError(400, 'Semester wajib diisi (maksimal 20 karakter).');
      }

      const course = await this.models.MataKuliah.findByPk(nextMkId);
      if (!course) throw new AppError(404, 'Mata kuliah tidak ditemukan.');

      await existing.update({ mkid: nextMkId, semester: nextSemester });
      const updated = await this.models.Krs.findByPk(existing.krsid, { include: this._krsIncludes() });
      this.realtimeHub?.publish('krs', { action: 'update', id_krs: String(existing.krsid) });
      return res.json(toKrsDto(updated));
    } catch (err) {
      return next(err);
    }
  }

  async remove(req, res, next) {
    try {
      const existing = await this.models.Krs.findByPk(req.params.id);
      if (!existing) {
        throw new AppError(404, 'Data KRS tidak ditemukan.');
      }
      if (req.user.role === USER_ROLES.MAHASISWA && String(existing.userid) !== String(req.user.id_user)) {
        throw new AppError(403, 'Anda tidak dapat menghapus KRS mahasiswa lain.');
      }

      await existing.destroy();
      this.realtimeHub?.publish('krs', { action: 'delete', id_krs: String(req.params.id) });
      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  }
}

module.exports = KrsController;
