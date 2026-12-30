const { Op, QueryTypes } = require('sequelize');
const AppError = require('../utils/AppError');
const {
  USER_ROLES,
  isSemesterInActiveTerm,
  assertSemesterInActiveTerm,
  resolveActiveSemesterKrsRows,
} = require('../utils/srsRules');
const { assertValidSemester } = require('../utils/srsValidators');
const { toCourseDto } = require('../utils/dtoMapper');

/**
 * Controller Mata Kuliah (PK: kodemk, FK: nidn -> dosen, semester 1-14).
 * Untuk Mahasiswa, membaca daftar mata kuliah KRS dari View `v_krs_mahasiswa`.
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

  _hasRawQuery() {
    return typeof this.models?.sequelize?.query === 'function';
  }

  _dosenInclude() {
    const { Dosen } = this.models;
    return [
      {
        model: Dosen,
        as: 'dosen',
        attributes: ['nidn', 'username', 'namadosen'],
        required: false,
      },
    ];
  }

  _validateCoursePayload({ kode_mk, nama_mk, semester, id_dosen, nidn }) {
    const kodemk = String(kode_mk || '').trim();
    const namamk = String(nama_mk || '').trim();
    const dosenKey = String(nidn || id_dosen || '').trim();

    if (!kodemk || !namamk || !semester || !dosenKey) {
      throw new AppError(400, 'Kode MK, nama MK, semester, dan dosen pengampu wajib diisi.');
    }
    if (kodemk.length > 10) throw new AppError(400, 'Kode MK maksimal 10 karakter.');
    if (namamk.length > 50) throw new AppError(400, 'Nama MK maksimal 50 karakter.');
    const cleanSemester = assertValidSemester(semester);

    return { kodemk, namamk, semester: cleanSemester, dosenKey };
  }

  async _resolveDosenNidn(dosenKey) {
    const { Dosen } = this.models;
    const byNidn = await Dosen.findOne({ where: { nidn: dosenKey } });
    if (byNidn) return byNidn.nidn;
    const byUsername = await Dosen.findOne({ where: { username: dosenKey } });
    if (byUsername) return byUsername.nidn;
    return null;
  }

  async list(req, res, next) {
    try {
      const actor = req.user;
      const { search = '', semester = '' } = req.query || {};
      const { MataKuliah, Dosen, Mahasiswa, Krs } = this.models;

      const filterWhere = {};
      if (semester && String(semester).trim()) {
        filterWhere.semester = String(semester).trim();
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
        const classesByMk = new Map();
        for (const row of rows) {
          const set = new Set(
            String(row.kelas || '')
              .split(',')
              .map((k) => k.trim().toUpperCase())
              .filter(Boolean)
          );
          classesByMk.set(String(row.kodemk), set);
        }
        if (this._hasRawQuery()) {
          const krsClassRows = await this.models.sequelize.query(
            'SELECT DISTINCT kodemk, kelas FROM v_krs_mahasiswa ORDER BY kelas ASC',
            { type: QueryTypes.SELECT }
          );
          for (const item of krsClassRows) {
            const key = String(item.kodemk);
            if (!classesByMk.has(key)) classesByMk.set(key, new Set());
            if (item.kelas) classesByMk.get(key).add(String(item.kelas).trim().toUpperCase());
          }
        }
        return res.json(
          rows.map((row) => {
            const merged = [...(classesByMk.get(String(row.kodemk)) || [])].sort();
            return toCourseDto(row, merged.join(','));
          })
        );
      }

      if (actor.role === USER_ROLES.DOSEN) {
        const dosen = await Dosen.findOne({ where: { username: actor.id_user } });
        if (!dosen) return res.json([]);
        const allRows = await MataKuliah.findAll({
          where: { nidn: dosen.nidn, ...filterWhere },
          include: this._dosenInclude(),
          order: [['kodemk', 'ASC']],
        });
        const rows = semester && String(semester).trim()
          ? allRows
          : allRows.filter((row) => isSemesterInActiveTerm(row.semester));

        // Kumpulkan daftar kelas aktif per matkul dari kolom matakuliah.kelas DAN View v_krs_mahasiswa
        const classesByMk = new Map();
        for (const row of rows) {
          const key = String(row.kodemk);
          const set = new Set(
            String(row.kelas || '')
              .split(',')
              .map((k) => k.trim().toUpperCase())
              .filter(Boolean)
          );
          classesByMk.set(key, set);
        }
        if (this._hasRawQuery()) {
          const krsClassRows = await this.models.sequelize.query(
            'SELECT DISTINCT kodemk, kelas FROM v_krs_mahasiswa WHERE nidn = :nidn ORDER BY kelas ASC',
            { replacements: { nidn: dosen.nidn }, type: QueryTypes.SELECT }
          );
          for (const item of krsClassRows) {
            const key = String(item.kodemk);
            if (!classesByMk.has(key)) classesByMk.set(key, new Set());
            if (item.kelas) classesByMk.get(key).add(String(item.kelas).trim().toUpperCase());
          }
        }

        return res.json(
          rows.map((row) => {
            const availableClasses = [...(classesByMk.get(String(row.kodemk)) || [])].sort();
            return toCourseDto(row, availableClasses.join(','));
          })
        );
      }

      if (actor.role === USER_ROLES.MAHASISWA) {
        const mhs = await Mahasiswa.findOne({ where: { username: actor.id_user } });
        if (!mhs) return res.json([]);

        if (this._hasRawQuery()) {
          const viewRows = await this.models.sequelize.query(
            `SELECT krsid, nim, namamhs, kodemk, namamk, semester, kelas, nidn, namadosen
             FROM v_krs_mahasiswa
             WHERE nim = :nim
             ORDER BY kodemk ASC`,
            { replacements: { nim: mhs.nim }, type: QueryTypes.SELECT }
          );
          const keyword = String(search || '').trim().toLowerCase();
          const activeRows = resolveActiveSemesterKrsRows(
            viewRows,
            req.query?.semester || process.env.ACTIVE_SEMESTER
          );
          const filtered = activeRows.filter((row) => {
            if (!keyword) return true;
            return (
              String(row.kodemk || '').toLowerCase().includes(keyword) ||
              String(row.namamk || '').toLowerCase().includes(keyword)
            );
          });
          return res.json(
            filtered.map((row) => ({
              id_mk: String(row.kodemk),
              kode_mk: String(row.kodemk),
              nama_mk: String(row.namamk),
              kelas: String(row.kelas || ''),
              id_dosen: String(row.nidn || ''),
              nama_dosen: String(row.namadosen || ''),
              jadwal: '',
              ruang: '',
              semester: String(row.semester || ''),
            }))
          );
        }

        const krsRows = await Krs.findAll({
          where: { nim: mhs.nim },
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
        const enriched = krsRows.map((entry) => ({
          entry,
          semester: entry.mataKuliah?.semester || entry.semester || '',
        }));
        const activeEnriched = resolveActiveSemesterKrsRows(
          enriched,
          req.query?.semester || process.env.ACTIVE_SEMESTER
        );
        return res.json(
          activeEnriched.map(({ entry }) => toCourseDto(entry.mataKuliah, entry.kelas))
        );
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
      const { kodemk, namamk, semester, dosenKey } = this._validateCoursePayload(req.body || {});
      assertSemesterInActiveTerm(semester);
      const nidn = await this._resolveDosenNidn(dosenKey);
      if (!nidn) {
        throw new AppError(400, 'Dosen pengampu harus merupakan akun berstatus Dosen yang valid.');
      }

      const created = await this.models.MataKuliah.create({ kodemk, namamk, semester, nidn });
      const full = await this.models.MataKuliah.findByPk(created.kodemk, {
        include: this._dosenInclude(),
      });
      this.realtimeHub?.publish('course', { action: 'create', id_mk: String(created.kodemk) });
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

      const { kodemk, namamk, semester, dosenKey } = this._validateCoursePayload({
        kode_mk: req.body?.kode_mk ?? existing.kodemk,
        nama_mk: req.body?.nama_mk ?? existing.namamk,
        semester: req.body?.semester ?? existing.semester,
        id_dosen: req.body?.id_dosen ?? req.body?.nidn ?? existing.nidn,
      });
      assertSemesterInActiveTerm(semester);

      const nidn = await this._resolveDosenNidn(dosenKey);
      if (!nidn) {
        throw new AppError(400, 'Dosen pengampu harus merupakan akun berstatus Dosen yang valid.');
      }

      await existing.update({ kodemk, namamk, semester, nidn });
      const updated = await this.models.MataKuliah.findByPk(kodemk, {
        include: this._dosenInclude(),
      });
      this.realtimeHub?.publish('course', { action: 'update', id_mk: String(kodemk) });
      return res.json(toCourseDto(updated));
    } catch (err) {
      return next(err);
    }
  }

  async remove(req, res, next) {
    try {
      const deleted = await this.models.MataKuliah.destroy({
        where: { kodemk: req.params.id },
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
