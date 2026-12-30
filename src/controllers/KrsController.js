const { QueryTypes } = require('sequelize');
const AppError = require('../utils/AppError');
const { USER_ROLES, assertSemesterInActiveTerm } = require('../utils/srsRules');
const { assertPositiveIntId } = require('../utils/srsValidators');
const { toKrsDto } = require('../utils/dtoMapper');

/**
 * Controller KRS Mahasiswa (PK: krsid, FK: nim -> mahasiswa, kodemk -> matakuliah, kelas).
 * Operasi baca memanfaatkan View `v_krs_mahasiswa`.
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

  _hasRawQuery() {
    return typeof this.models?.sequelize?.query === 'function';
  }

  _krsIncludes() {
    const { MataKuliah, Mahasiswa } = this.models;
    return [
      { model: MataKuliah, as: 'mataKuliah', attributes: ['kodemk', 'namamk', 'semester', 'nidn'], required: true },
      { model: Mahasiswa, as: 'mahasiswa', attributes: ['nim', 'username', 'namamhs'], required: false },
    ];
  }

  async _resolveMahasiswaByActorOrParam(actor, idMahasiswa, nimParam) {
    const { Mahasiswa } = this.models;
    if (actor.role === USER_ROLES.MAHASISWA) {
      return Mahasiswa.findOne({ where: { username: actor.id_user } });
    }
    const key = String(nimParam || idMahasiswa || '').trim();
    if (!key) return null;
    const byNim = await Mahasiswa.findOne({ where: { nim: key } });
    if (byNim) return byNim;
    return Mahasiswa.findOne({ where: { username: key } });
  }

  async list(req, res, next) {
    try {
      const actor = req.user;
      const { search = '', kelas = '', id_mk = null, nim = null } = req.query || {};
      const keyword = String(search || '').trim().toLowerCase();

      if (this._hasRawQuery()) {
        const clauses = [];
        const replacements = {};
        if (kelas && String(kelas).trim()) {
          clauses.push('LOWER(kelas) = LOWER(:kelas)');
          replacements.kelas = String(kelas).trim();
        }
        if (id_mk) {
          clauses.push('kodemk = :kodemk');
          replacements.kodemk = String(id_mk).trim();
        }
        if (actor.role === USER_ROLES.MAHASISWA) {
          const mhs = await this.models.Mahasiswa.findOne({ where: { username: actor.id_user } });
          if (!mhs) return res.json([]);
          clauses.push('nim = :nim');
          replacements.nim = mhs.nim;
        } else if (actor.role === USER_ROLES.DOSEN) {
          const dosen = await this.models.Dosen.findOne({ where: { username: actor.id_user } });
          if (!dosen) return res.json([]);
          clauses.push('nidn = :nidn');
          replacements.nidn = dosen.nidn;
        } else if (nim) {
          clauses.push('nim = :nim');
          replacements.nim = String(nim).trim();
        }

        const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
        const rows = await this.models.sequelize.query(
          `SELECT krsid, nim, namamhs, kodemk, namamk, semester, kelas, nidn, namadosen
           FROM v_krs_mahasiswa ${whereSql} ORDER BY krsid DESC`,
          { replacements, type: QueryTypes.SELECT }
        );
        const mapped = rows
          .map((row) => ({
            id_krs: String(row.krsid),
            id_mahasiswa: String(row.nim),
            nim: String(row.nim),
            nama_mahasiswa: String(row.namamhs || ''),
            id_mk: String(row.kodemk),
            kode_mk: String(row.kodemk),
            nama_mk: String(row.namamk || ''),
            kelas: String(row.kelas || ''),
            semester: String(row.semester || ''),
          }))
          .filter((item) => {
            if (!keyword) return true;
            return (
              item.kode_mk.toLowerCase().includes(keyword) ||
              item.nama_mk.toLowerCase().includes(keyword) ||
              item.nim.toLowerCase().includes(keyword) ||
              item.nama_mahasiswa.toLowerCase().includes(keyword) ||
              item.kelas.toLowerCase().includes(keyword)
            );
          });
        return res.json(mapped);
      }

      const where = {};
      if (kelas && String(kelas).trim()) where.kelas = String(kelas).trim().toUpperCase();
      if (id_mk) where.kodemk = String(id_mk).trim();

      if (actor.role === USER_ROLES.MAHASISWA) {
        const mhs = await this.models.Mahasiswa.findOne({ where: { username: actor.id_user } });
        if (!mhs) return res.json([]);
        where.nim = mhs.nim;
      } else if (nim) {
        where.nim = String(nim).trim();
      }

      const rows = await this.models.Krs.findAll({
        where,
        include: this._krsIncludes(),
        order: [['krsid', 'DESC']],
      });

      const mapped = rows.map(toKrsDto).filter((item) => {
        if (!keyword) return true;
        return (
          item.kode_mk.toLowerCase().includes(keyword) ||
          item.nama_mk.toLowerCase().includes(keyword) ||
          item.nim.toLowerCase().includes(keyword) ||
          item.nama_mahasiswa.toLowerCase().includes(keyword)
        );
      });

      return res.json(mapped);
    } catch (err) {
      return next(err);
    }
  }

  async detail(req, res, next) {
    try {
      const krsId = assertPositiveIntId(req.params.id, 'ID KRS');
      const row = await this.models.Krs.findByPk(krsId, { include: this._krsIncludes() });
      if (!row) {
        throw new AppError(404, 'Data KRS tidak ditemukan.');
      }
      if (req.user.role === USER_ROLES.MAHASISWA && String(row.mahasiswa?.username) !== String(req.user.id_user)) {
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
      const { id_mahasiswa, nim, id_mk, kode_mk, kelas } = req.body || {};
      const cleanKodeMk = String(kode_mk || id_mk || '').trim();
      const cleanKelas = String(kelas || '').trim().toUpperCase();

      if (!cleanKodeMk || !cleanKelas) {
        throw new AppError(400, 'Mahasiswa, mata kuliah, dan kelas wajib diisi.');
      }
      if (!/^[A-Z]{1,2}$/.test(cleanKelas)) {
        throw new AppError(400, 'Format kelas tidak valid (1–2 huruf kapital, contoh: A, B, AA).');
      }

      const [mhs, course] = await Promise.all([
        this._resolveMahasiswaByActorOrParam(actor, id_mahasiswa, nim),
        this.models.MataKuliah.findByPk(cleanKodeMk),
      ]);
      if (!mhs) throw new AppError(400, 'Mahasiswa KRS tidak ditemukan.');
      if (!course) throw new AppError(404, 'Mata kuliah tidak ditemukan.');
      assertSemesterInActiveTerm(course.semester);

      if (typeof this.models.Krs.findOne === 'function') {
        const duplicate = await this.models.Krs.findOne({
          where: { nim: mhs.nim, kodemk: course.kodemk },
        });
        if (duplicate) {
          throw new AppError(409, 'Mahasiswa sudah terdaftar pada mata kuliah ini.');
        }
      }

      const created = await this.models.Krs.create({
        nim: mhs.nim,
        kodemk: course.kodemk,
        kelas: cleanKelas,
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
      const krsId = assertPositiveIntId(req.params.id, 'ID KRS');
      const existing = await this.models.Krs.findByPk(krsId, { include: this._krsIncludes() });
      if (!existing) {
        throw new AppError(404, 'Data KRS tidak ditemukan.');
      }
      if (req.user.role === USER_ROLES.MAHASISWA && String(existing.mahasiswa?.username) !== String(req.user.id_user)) {
        throw new AppError(403, 'Anda tidak dapat mengubah KRS mahasiswa lain.');
      }

      const nextKodeMk = req.body?.kode_mk || req.body?.id_mk
        ? String(req.body.kode_mk || req.body.id_mk).trim()
        : existing.kodemk;
      const nextKelas = req.body?.kelas !== undefined
        ? String(req.body.kelas).trim().toUpperCase()
        : existing.kelas;

      if (!/^[A-Z]{1,2}$/.test(nextKelas)) {
        throw new AppError(400, 'Format kelas tidak valid (1–2 huruf kapital, contoh: A, B, AA).');
      }

      const course = await this.models.MataKuliah.findByPk(nextKodeMk);
      if (!course) throw new AppError(404, 'Mata kuliah tidak ditemukan.');
      assertSemesterInActiveTerm(course.semester);

      await existing.update({ kodemk: nextKodeMk, kelas: nextKelas });
      const updated = await this.models.Krs.findByPk(existing.krsid, { include: this._krsIncludes() });
      this.realtimeHub?.publish('krs', { action: 'update', id_krs: String(existing.krsid) });
      return res.json(toKrsDto(updated));
    } catch (err) {
      return next(err);
    }
  }

  async remove(req, res, next) {
    try {
      const krsId = assertPositiveIntId(req.params.id, 'ID KRS');
      const existing = await this.models.Krs.findByPk(krsId, { include: this._krsIncludes() });
      if (!existing) {
        throw new AppError(404, 'Data KRS tidak ditemukan.');
      }
      if (req.user.role === USER_ROLES.MAHASISWA && String(existing.mahasiswa?.username) !== String(req.user.id_user)) {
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
