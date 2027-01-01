const { Op, QueryTypes } = require('sequelize');
const AppError = require('../utils/AppError');
const { assertSemesterInActiveTerm, isSemesterInActiveTerm } = require('../utils/srsRules');
const {
  assertValidRole,
  assertValidPassword,
  assertUserFieldConstraints,
  assertValidSemester,
} = require('../utils/srsValidators');
const { toApiRole, toDbStatus, toUserDto } = require('../utils/dtoMapper');

const PROFILE_INCLUDES = [
  { association: 'adminProfile', required: false },
  { association: 'dosenProfile', required: false },
  { association: 'mahasiswaProfile', required: false },
];

/**
 * Controller Manajemen User oleh Admin (REQ-ADM-1..5):
 * - list() membaca View `v_ringkasan_user`
 * - create() memanggil Stored Procedure `sp_tambah_dosen` untuk Dosen
 * - toggleStatus() memanggil `sp_nonaktifkan_mahasiswa` / `sp_nonaktifkan_user` saat menonaktifkan
 * - remove() memicu Trigger `trg_prevent_delete_mahasiswa` untuk mencegah penghapusan Mahasiswa
 */
class UserController {
  constructor({ models, passwordHasher, realtimeHub = null }) {
    this.models = models;
    this.passwordHasher = passwordHasher;
    this.realtimeHub = realtimeHub;
    this.list = this.list.bind(this);
    this.detail = this.detail.bind(this);
    this.create = this.create.bind(this);
    this.update = this.update.bind(this);
    this.importCsv = this.importCsv.bind(this);
    this.toggleStatus = this.toggleStatus.bind(this);
    this.resetPassword = this.resetPassword.bind(this);
    this.remove = this.remove.bind(this);
  }

  _hasRawQuery() {
    return typeof this.models?.sequelize?.query === 'function';
  }

  _mapSummaryRowToDto(r) {
    return {
      id_user: String(r.username),
      nomor_induk: String(r.nomor_induk || r.username),
      nama_lengkap: String(r.nama_lengkap || r.username),
      email: String(r.email || ''),
      role: toApiRole(r.status),
      prodi: '',
      is_active: Boolean(r.is_active),
      created_at: '',
      updated_at: '',
    };
  }

  async _createRoleProfile(dbStatus, { username, nomorInduk, namaLengkap, email }, transaction) {
    const { Admin, Dosen, Mahasiswa } = this.models;
    if (dbStatus === 'admin') {
      return Admin.create({ nik: nomorInduk, username, namaadmin: namaLengkap, email }, { transaction });
    }
    if (dbStatus === 'dosen') {
      return Dosen.create({ nidn: nomorInduk, username, namadosen: namaLengkap, email }, { transaction });
    }
    return Mahasiswa.create({ nim: nomorInduk, username, namamhs: namaLengkap, email }, { transaction });
  }

  async _deleteRoleProfiles(username, transaction) {
    const { Admin, Dosen, Mahasiswa } = this.models;
    await Admin.destroy({ where: { username }, transaction });
    await Dosen.destroy({ where: { username }, transaction });
    await Mahasiswa.destroy({ where: { username }, transaction });
  }

  async _assertEmailAvailableAcrossTables(cleanEmail, excludeUsername = null) {
    if (this._hasRawQuery()) {
      const rows = await this.models.sequelize.query(
        'SELECT username FROM v_ringkasan_user WHERE LOWER(email) = :email',
        { replacements: { email: cleanEmail }, type: QueryTypes.SELECT }
      );
      if (rows.some((r) => String(r.username) !== String(excludeUsername || ''))) {
        throw new AppError(409, 'Email sudah terdaftar.');
      }
      return;
    }

    const { Admin, Dosen, Mahasiswa } = this.models;
    if (!Admin || !Dosen || !Mahasiswa) return;
    const where = {
      email: { [Op.iLike]: cleanEmail },
      ...(excludeUsername ? { username: { [Op.ne]: excludeUsername } } : {}),
    };
    const [a, d, m] = await Promise.all([
      Admin.findOne({ where, attributes: ['username'] }),
      Dosen.findOne({ where, attributes: ['username'] }),
      Mahasiswa.findOne({ where, attributes: ['username'] }),
    ]);
    if (a || d || m) {
      throw new AppError(409, 'Email sudah terdaftar.');
    }
  }

  async list(req, res, next) {
    try {
      const { search = '', role = null, is_active = null } = req.query || {};
      const keyword = String(search || '').trim().toLowerCase();

      if (this._hasRawQuery()) {
        const clauses = [];
        const replacements = {};
        if (role) {
          assertValidRole(role);
          clauses.push('status = :status');
          replacements.status = toDbStatus(role);
        }
        if (is_active === 'true' || is_active === 'false') {
          clauses.push('is_active = :isActive');
          replacements.isActive = is_active === 'true';
        }
        const whereSql = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
        const rows = await this.models.sequelize.query(
          `SELECT username, status, is_active, nomor_induk, nama_lengkap, email FROM v_ringkasan_user ${whereSql} ORDER BY username ASC`,
          { replacements, type: QueryTypes.SELECT }
        );
        const users = rows
          .map((r) => this._mapSummaryRowToDto(r))
          .filter((u) => {
            if (!keyword) return true;
            return (
              u.nama_lengkap.toLowerCase().includes(keyword) ||
              u.nomor_induk.toLowerCase().includes(keyword) ||
              u.email.toLowerCase().includes(keyword)
            );
          });
        return res.json(users);
      }

      const where = {};
      if (role) {
        assertValidRole(role);
        where.status = toDbStatus(role);
      }
      if (is_active === 'true' || is_active === 'false') {
        where.is_active = is_active === 'true';
      }

      const rows = await this.models.User.findAll({
        where,
        include: PROFILE_INCLUDES,
        order: [['username', 'ASC']],
      });

      const users = rows
        .map(toUserDto)
        .filter((u) => {
          if (!keyword) return true;
          return (
            u.nama_lengkap.toLowerCase().includes(keyword) ||
            u.nomor_induk.toLowerCase().includes(keyword) ||
            u.email.toLowerCase().includes(keyword)
          );
        });

      return res.json(users);
    } catch (err) {
      return next(err);
    }
  }

  async detail(req, res, next) {
    try {
      if (this._hasRawQuery()) {
        const rows = await this.models.sequelize.query(
          'SELECT username, status, is_active, nomor_induk, nama_lengkap, email FROM v_ringkasan_user WHERE username = :username LIMIT 1',
          { replacements: { username: String(req.params.id) }, type: QueryTypes.SELECT }
        );
        if (rows.length === 0) throw new AppError(404, 'Pengguna tidak ditemukan.');
        return res.json(this._mapSummaryRowToDto(rows[0]));
      }

      const row = await this.models.User.findByPk(req.params.id, { include: PROFILE_INCLUDES });
      if (!row) {
        throw new AppError(404, 'Pengguna tidak ditemukan.');
      }
      return res.json(toUserDto(row));
    } catch (err) {
      return next(err);
    }
  }

  async _normalizeInitialCourseAssignment(
    dbStatus,
    { kode_mk, nama_mk, semester, kelas },
    reservedCodes = null
  ) {
    const cleanKodeMk = String(kode_mk || '').trim().toUpperCase();
    const cleanNamaMk = String(nama_mk || '').trim();
    const rawSemester = String(semester || '').trim();
    const rawKelas = String(kelas || '').trim();

    if (!cleanKodeMk && !cleanNamaMk) {
      return null;
    }
    if (cleanKodeMk.length > 10) {
      throw new AppError(400, 'Kode MK maksimal 10 karakter.');
    }
    if (cleanNamaMk.length > 50) {
      throw new AppError(400, 'Nama MK maksimal 50 karakter.');
    }

    if (dbStatus === 'dosen') {
      const kelasList = rawKelas
        ? [...new Set(rawKelas.split(',').map((k) => k.trim().toUpperCase()).filter(Boolean))].sort()
        : [];
      for (const k of kelasList) {
        if (!/^[A-Z]{1,2}$/.test(k)) {
          throw new AppError(400, 'Format kelas tidak valid (1–2 huruf kapital, contoh: A atau A,B).');
        }
      }
      let cleanSemester = rawSemester ? assertValidSemester(rawSemester) : '1';
      let resolvedKodeMk = cleanKodeMk;

      if (resolvedKodeMk && this._hasRawQuery()) {
        const byCode = await this.models.sequelize.query(
          'SELECT kodemk, namamk, semester FROM matakuliah WHERE UPPER(kodemk) = :kodemk LIMIT 1',
          { replacements: { kodemk: resolvedKodeMk }, type: QueryTypes.SELECT }
        );
        if (byCode.length > 0 && byCode[0].semester) {
          cleanSemester = String(byCode[0].semester);
        }
      }

      if (!resolvedKodeMk && cleanNamaMk && this._hasRawQuery()) {
        const existing = await this.models.sequelize.query(
          'SELECT kodemk, semester FROM matakuliah WHERE LOWER(namamk) = LOWER(:namamk) LIMIT 1',
          { replacements: { namamk: cleanNamaMk }, type: QueryTypes.SELECT }
        );
        if (existing.length > 0) {
          resolvedKodeMk = String(existing[0].kodemk);
          if (existing[0].semester) cleanSemester = String(existing[0].semester);
        } else {
          const countRows = await this.models.sequelize.query(
            'SELECT COUNT(*)::int AS total FROM matakuliah',
            { type: QueryTypes.SELECT }
          );
          let seq = Number(countRows[0]?.total || 0) + 1;
          resolvedKodeMk = `MK${String(seq).padStart(3, '0')}`;
          while (true) {
            const clashInBatch = reservedCodes && reservedCodes.has(resolvedKodeMk.toUpperCase());
            if (!clashInBatch) {
              const clash = await this.models.sequelize.query(
                'SELECT 1 FROM matakuliah WHERE UPPER(kodemk) = :kodemk LIMIT 1',
                { replacements: { kodemk: resolvedKodeMk }, type: QueryTypes.SELECT }
              );
              if (clash.length === 0) break;
            }
            seq += 1;
            resolvedKodeMk = `MK${String(seq).padStart(3, '0')}`;
          }
        }
      }

      if (resolvedKodeMk && reservedCodes) {
        reservedCodes.add(resolvedKodeMk.toUpperCase());
      }

      if (!cleanNamaMk && resolvedKodeMk && this._hasRawQuery()) {
        const existing = await this.models.sequelize.query(
          'SELECT namamk FROM matakuliah WHERE UPPER(kodemk) = :kodemk LIMIT 1',
          { replacements: { kodemk: resolvedKodeMk }, type: QueryTypes.SELECT }
        );
        if (existing.length === 0) {
          throw new AppError(400, 'Nama mata kuliah wajib diisi untuk mata kuliah baru.');
        }
      }

      assertSemesterInActiveTerm(cleanSemester);

      return {
        kodemk: resolvedKodeMk || null,
        namamk: cleanNamaMk || null,
        semester: cleanSemester,
        kelas: kelasList.length > 0 ? kelasList.join(',') : null,
      };
    }

    if (dbStatus === 'mhs') {
      const cleanKelas = rawKelas.toUpperCase();
      if (!/^[A-Z]{1,2}$/.test(cleanKelas)) {
        throw new AppError(400, 'Kelas mahasiswa wajib diisi (1–2 huruf kapital, contoh: A, B, AA).');
      }
      if (this._hasRawQuery()) {
        const existing = cleanKodeMk
          ? await this.models.sequelize.query(
              'SELECT semester FROM matakuliah WHERE UPPER(kodemk) = :kodemk LIMIT 1',
              { replacements: { kodemk: cleanKodeMk }, type: QueryTypes.SELECT }
            )
          : await this.models.sequelize.query(
              'SELECT semester FROM matakuliah WHERE LOWER(namamk) = LOWER(:namamk) LIMIT 1',
              { replacements: { namamk: cleanNamaMk }, type: QueryTypes.SELECT }
            );
        if (existing.length > 0 && existing[0].semester) {
          assertSemesterInActiveTerm(existing[0].semester);
        }
      }
      return {
        kodemk: cleanKodeMk || null,
        namamk: cleanNamaMk || null,
        semester: null,
        kelas: cleanKelas,
      };
    }

    return null;
  }

  async _normalizeCourseAssignmentsList(dbStatus, body = {}) {
    const rawList = Array.isArray(body.course_assignments)
      ? body.course_assignments
      : body.kode_mk || body.nama_mk
        ? [
            {
              kode_mk: body.kode_mk,
              nama_mk: body.nama_mk,
              semester: body.semester,
              kelas: body.kelas,
            },
          ]
        : [];

    const normalized = [];
    const seenKeys = new Set();
    const reservedCodes = new Set();
    for (const item of rawList) {
      if (!item || typeof item !== 'object') continue;
      const entry = await this._normalizeInitialCourseAssignment(
        dbStatus,
        {
          kode_mk: item.kode_mk,
          nama_mk: item.nama_mk,
          semester: item.semester,
          kelas: item.kelas,
        },
        reservedCodes
      );
      if (!entry) continue;
      const key = entry.kodemk
        ? `code:${entry.kodemk.toUpperCase()}`
        : `name:${String(entry.namamk || '').toLowerCase()}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      normalized.push(entry);
    }
    return normalized;
  }

  async _applyDosenCourseAssignments(
    nidn,
    assignments = [],
    { replaceExisting = false, existingNidn = null, transaction = null } = {}
  ) {
    const keptCodes = new Set();
    const txOpt = transaction ? { transaction } : {};
    const ownerNidns = [...new Set([String(nidn), ...(existingNidn ? [String(existingNidn)] : [])])];

    if (replaceExisting) {
      for (const item of assignments) {
        if (!item.kelas) {
          throw new AppError(
            400,
            `Minimal 1 kelas wajib dipilih untuk mata kuliah ${item.kodemk || item.namamk || ''}.`
          );
        }
      }
    }

    if (this._hasRawQuery()) {
      for (const item of assignments) {
        const lookupKode = item.kodemk ? String(item.kodemk).toUpperCase() : '';
        const lookupNama = item.namamk ? String(item.namamk).trim() : '';
        const existingRows = await this.models.sequelize.query(
          `SELECT kodemk FROM matakuliah
           WHERE (:kodemk <> '' AND UPPER(kodemk) = :kodemk)
              OR (:namamk <> '' AND LOWER(namamk) = LOWER(:namamk))
           LIMIT 1`,
          {
            replacements: { kodemk: lookupKode, namamk: lookupNama },
            type: QueryTypes.SELECT,
            ...txOpt,
          }
        );

        if (existingRows.length > 0) {
          const foundKode = String(existingRows[0].kodemk);
          keptCodes.add(foundKode.toUpperCase());
          const kelasExpr = replaceExisting ? ':kelas' : 'COALESCE(:kelas, kelas)';
          await this.models.sequelize.query(
            `UPDATE matakuliah
             SET nidn = :nidn,
                 kelas = ${kelasExpr}
             WHERE kodemk = :kodemk`,
            {
              replacements: {
                nidn: String(nidn),
                kelas: item.kelas || null,
                kodemk: foundKode,
              },
              ...txOpt,
            }
          );
        } else {
          if (!lookupKode || !lookupNama) {
            throw new AppError(400, 'Kode dan nama mata kuliah wajib diisi untuk mata kuliah baru.');
          }
          keptCodes.add(lookupKode);
          await this.models.sequelize.query(
            `INSERT INTO matakuliah (kodemk, namamk, nidn, semester, kelas)
             VALUES (:kodemk, :namamk, :nidn, :semester, :kelas)`,
            {
              replacements: {
                kodemk: lookupKode,
                namamk: lookupNama,
                nidn: String(nidn),
                semester: item.semester || '1',
                kelas: item.kelas || null,
              },
              ...txOpt,
            }
          );
        }
      }

      if (replaceExisting) {
        const currentRows = await this.models.sequelize.query(
          'SELECT kodemk, semester FROM matakuliah WHERE nidn IN (:ownerNidns)',
          { replacements: { ownerNidns }, type: QueryTypes.SELECT, ...txOpt }
        );
        for (const row of currentRows) {
          const code = String(row.kodemk);
          if (!isSemesterInActiveTerm(row.semester)) continue;
          if (keptCodes.has(code.toUpperCase())) continue;

          const [krsCountRows, bcCountRows] = await Promise.all([
            this.models.sequelize.query(
              'SELECT COUNT(*)::int AS total FROM krs WHERE kodemk = :kodemk',
              { replacements: { kodemk: code }, type: QueryTypes.SELECT, ...txOpt }
            ),
            this.models.sequelize.query(
              'SELECT COUNT(*)::int AS total FROM infobroadcast WHERE kodemk = :kodemk',
              { replacements: { kodemk: code }, type: QueryTypes.SELECT, ...txOpt }
            ),
          ]);
          const hasRelated =
            Number(krsCountRows[0]?.total || 0) > 0 || Number(bcCountRows[0]?.total || 0) > 0;
          if (hasRelated) {
            throw new AppError(
              400,
              `Mata kuliah ${code} sudah memiliki data KRS/broadcast sehingga tidak bisa dilepas. Untuk mengganti dosen pengampu, tambahkan MK ini pada akun dosen penggantinya.`
            );
          }
          await this.models.sequelize.query('DELETE FROM matakuliah WHERE kodemk = :kodemk', {
            replacements: { kodemk: code },
            ...txOpt,
          });
        }
      }
      return;
    }

    // Fallback ORM untuk unit test tanpa raw query
    const { MataKuliah, Krs, InfoBroadcast } = this.models;
    if (!MataKuliah) return;
    for (const item of assignments) {
      const lookupKode = item.kodemk ? String(item.kodemk).toUpperCase() : '';
      const existing = lookupKode && MataKuliah.findByPk ? await MataKuliah.findByPk(lookupKode, txOpt) : null;
      if (existing) {
        keptCodes.add(String(existing.kodemk).toUpperCase());
        await existing.update(
          { nidn: String(nidn), kelas: replaceExisting ? item.kelas : (item.kelas || existing.kelas || null) },
          txOpt
        );
      } else {
        keptCodes.add(lookupKode);
        await MataKuliah.create(
          {
            kodemk: lookupKode,
            namamk: item.namamk || lookupKode,
            nidn: String(nidn),
            semester: item.semester || '1',
            kelas: item.kelas || null,
          },
          txOpt
        );
      }
    }
    if (replaceExisting && MataKuliah.findAll) {
      const currentRows = await MataKuliah.findAll({
        where: { nidn: ownerNidns },
        ...txOpt,
      });
      for (const row of currentRows) {
        const code = String(row.kodemk);
        if (!isSemesterInActiveTerm(row.semester)) continue;
        if (keptCodes.has(code.toUpperCase())) continue;
        const krsCount = Krs?.count ? await Krs.count({ where: { kodemk: code }, ...txOpt }) : 0;
        const bcCount = InfoBroadcast?.count
          ? await InfoBroadcast.count({ where: { kodemk: code }, ...txOpt })
          : 0;
        if (krsCount > 0 || bcCount > 0) {
          throw new AppError(
            400,
            `Mata kuliah ${code} sudah memiliki data KRS/broadcast sehingga tidak bisa dilepas. Untuk mengganti dosen pengampu, tambahkan MK ini pada akun dosen penggantinya.`
          );
        }
        await row.destroy(txOpt);
      }
    }
  }

  async _applyMahasiswaKrsAssignments(nim, assignments = [], { transaction = null } = {}) {
    const txOpt = transaction ? { transaction } : {};
    if (this._hasRawQuery()) {
      for (const item of assignments) {
        const lookupKode = item.kodemk ? String(item.kodemk).toUpperCase() : '';
        const lookupNama = item.namamk ? String(item.namamk).trim() : '';
        const mkRows = await this.models.sequelize.query(
          `SELECT kodemk FROM matakuliah
           WHERE (:kodemk <> '' AND UPPER(kodemk) = :kodemk)
              OR (:namamk <> '' AND LOWER(namamk) = LOWER(:namamk))
           LIMIT 1`,
          {
            replacements: { kodemk: lookupKode, namamk: lookupNama },
            type: QueryTypes.SELECT,
            ...txOpt,
          }
        );
        if (mkRows.length === 0) {
          throw new AppError(
            400,
            `Mata kuliah ${lookupKode || lookupNama} belum terdaftar. Daftarkan MK dan dosen pengampunya dulu.`
          );
        }
        const foundKode = String(mkRows[0].kodemk);
        const existingKrs = await this.models.sequelize.query(
          'SELECT krsid, kelas FROM krs WHERE nim = :nim AND kodemk = :kodemk LIMIT 1',
          { replacements: { nim: String(nim), kodemk: foundKode }, type: QueryTypes.SELECT, ...txOpt }
        );
        if (existingKrs.length > 0) {
          if (item.kelas && String(existingKrs[0].kelas || '').toUpperCase() !== item.kelas) {
            await this.models.sequelize.query(
              'UPDATE krs SET kelas = :kelas WHERE krsid = :krsid',
              { replacements: { kelas: item.kelas, krsid: existingKrs[0].krsid }, ...txOpt }
            );
          }
        } else {
          await this.models.sequelize.query(
            'INSERT INTO krs (nim, kodemk, kelas) VALUES (:nim, :kodemk, :kelas)',
            { replacements: { nim: String(nim), kodemk: foundKode, kelas: item.kelas }, ...txOpt }
          );
        }
      }
      return;
    }

    const { MataKuliah, Krs } = this.models;
    if (!Krs) return;
    for (const item of assignments) {
      const foundKode = item.kodemk ? String(item.kodemk).toUpperCase() : '';
      if (MataKuliah?.findByPk) {
        const mk = await MataKuliah.findByPk(foundKode, txOpt);
        if (!mk) {
          throw new AppError(
            400,
            `Mata kuliah ${foundKode || item.namamk} belum terdaftar. Daftarkan MK dan dosen pengampunya dulu.`
          );
        }
      }
      const existingKrs = Krs.findOne
        ? await Krs.findOne({ where: { nim: String(nim), kodemk: foundKode }, ...txOpt })
        : null;
      if (existingKrs) {
        if (item.kelas && String(existingKrs.kelas || '').toUpperCase() !== item.kelas) {
          await existingKrs.update({ kelas: item.kelas }, txOpt);
        }
      } else if (Krs.create) {
        await Krs.create({ nim: String(nim), kodemk: foundKode, kelas: item.kelas }, txOpt);
      }
    }
  }

  _parseCsvLine(line, delimiter) {
    const cells = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        cells.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    cells.push(current.trim());
    return cells;
  }

  _parseCsvText(rawText) {
    const rawStr = String(rawText || '');
    if (rawStr.includes('\u0000') || rawStr.startsWith('PK\u0003\u0004')) {
      throw new AppError(
        400,
        'File yang dikirim bukan teks CSV (kemungkinan file Excel .xlsx). Simpan dulu sebagai CSV UTF-8 (.csv) di Excel.'
      );
    }
    const cleaned = rawStr.replace(/^\uFEFF/, '');
    const lines = cleaned
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0);
    if (lines.length < 2) {
      throw new AppError(400, 'CSV minimal berisi 1 baris header dan 1 baris data.');
    }
    const headerLine = lines[0];
    const semiCount = (headerLine.match(/;/g) || []).length;
    const commaCount = (headerLine.match(/,/g) || []).length;
    const delimiter = semiCount > commaCount ? ';' : ',';

    const headers = this._parseCsvLine(headerLine, delimiter).map((h) =>
      h.toLowerCase().replace(/\s+/g, '_')
    );
    const hasIdCol = headers.some((h) => ['nomor_induk', 'nidn', 'nim'].includes(h));
    const hasNameCol = headers.some((h) => ['nama_lengkap', 'nama'].includes(h));
    const hasEmailCol = headers.includes('email');
    if (!hasIdCol || !hasNameCol || !hasEmailCol) {
      throw new AppError(
        400,
        'Header CSV tidak sesuai. Minimal wajib ada kolom: nomor_induk (atau nidn/nim), nama_lengkap (atau nama), dan email.'
      );
    }
    const rows = [];
    for (let i = 1; i < lines.length; i += 1) {
      const values = this._parseCsvLine(lines[i], delimiter);
      const record = {};
      headers.forEach((h, idx) => {
        if (h) record[h] = values[idx] ?? '';
      });
      rows.push({ rowNumber: i + 1, data: record });
    }
    return rows;
  }

  async create(req, res, next) {
    try {
      const {
        nomor_induk,
        username,
        nama_lengkap,
        email,
        password,
        role,
        is_active = true,
      } = req.body || {};
      if (!nomor_induk || !nama_lengkap || !email || !password || !role) {
        throw new AppError(400, 'Seluruh kolom wajib harus diisi.');
      }
      assertValidRole(role);
      const { nomorInduk: cleanNomorInduk, namaLengkap: cleanNama, email: cleanEmail } =
        assertUserFieldConstraints(role, { nomor_induk, nama_lengkap, email });
      const cleanPassword = assertValidPassword(password, 'Kata sandi');
      await this._assertEmailAvailableAcrossTables(cleanEmail);

      const dbStatus = toDbStatus(role);
      const assignments = await this._normalizeCourseAssignmentsList(dbStatus, req.body || {});
      const firstAssign = assignments[0] || null;
      const extraAssigns = assignments.slice(1);
      const hashedPass = await this.passwordHasher.hash(cleanPassword);
      const cleanUsername = String(username || cleanNomorInduk).trim();

      const runAtomic = async (fn) => {
        if (typeof this.models?.sequelize?.transaction === 'function') {
          return this.models.sequelize.transaction(fn);
        }
        return fn(null);
      };

      if (dbStatus === 'dosen' && this._hasRawQuery()) {
        await runAtomic(async (transaction) => {
          const txOpt = transaction ? { transaction } : {};
          await this.models.sequelize.query(
            'CALL sp_tambah_dosen(:username, :pass, :nidn, :namadosen, :email, :kodemk, :namamk, :semester, :kelas)',
            {
              replacements: {
                username: cleanUsername,
                pass: hashedPass,
                nidn: cleanNomorInduk,
                namadosen: cleanNama,
                email: cleanEmail,
                kodemk: firstAssign?.kodemk ?? null,
                namamk: firstAssign?.namamk ?? null,
                semester: firstAssign?.semester ?? '1',
                kelas: firstAssign?.kelas ?? null,
              },
              ...txOpt,
            }
          );
          if (extraAssigns.length > 0) {
            await this._applyDosenCourseAssignments(cleanNomorInduk, extraAssigns, { transaction });
          }
          if (is_active === false) {
            await this.models.sequelize.query('CALL sp_nonaktifkan_user(:username)', {
              replacements: { username: cleanUsername },
              ...txOpt,
            });
          }
        });
      } else if (dbStatus === 'mhs' && this._hasRawQuery()) {
        await runAtomic(async (transaction) => {
          const txOpt = transaction ? { transaction } : {};
          await this.models.sequelize.query(
            'CALL sp_tambah_mahasiswa(:username, :pass, :nim, :namamhs, :email, :kodemk, :namamk, :kelas)',
            {
              replacements: {
                username: cleanUsername,
                pass: hashedPass,
                nim: cleanNomorInduk,
                namamhs: cleanNama,
                email: cleanEmail,
                kodemk: firstAssign?.kodemk ?? null,
                namamk: firstAssign?.namamk ?? null,
                kelas: firstAssign?.kelas ?? null,
              },
              ...txOpt,
            }
          );
          if (extraAssigns.length > 0) {
            await this._applyMahasiswaKrsAssignments(cleanNomorInduk, extraAssigns, { transaction });
          }
          if (is_active === false) {
            await this.models.sequelize.query('CALL sp_nonaktifkan_mahasiswa(:nim)', {
              replacements: { nim: cleanNomorInduk },
              ...txOpt,
            });
          }
        });
      } else {
        await this.models.sequelize.transaction(async (transaction) => {
          await this.models.User.create(
            { username: cleanUsername, pass: hashedPass, status: dbStatus, is_active: Boolean(is_active) },
            { transaction }
          );
          await this._createRoleProfile(
            dbStatus,
            {
              username: cleanUsername,
              nomorInduk: cleanNomorInduk,
              namaLengkap: cleanNama,
              email: cleanEmail,
            },
            transaction
          );
          if (dbStatus === 'dosen' && assignments.length > 0) {
            await this._applyDosenCourseAssignments(cleanNomorInduk, assignments, { transaction });
          } else if (dbStatus === 'mhs' && assignments.length > 0) {
            await this._applyMahasiswaKrsAssignments(cleanNomorInduk, assignments, { transaction });
          }
        });
      }

      const fullUser = await this.models.User.findByPk(cleanUsername, { include: PROFILE_INCLUDES });
      const dto = toUserDto(fullUser);
      this.realtimeHub?.publish('users_updated', { id_user: dto.id_user });
      if (assignments.length > 0) {
        this.realtimeHub?.publish('courses_updated', { kode_mk: firstAssign?.kodemk || '' });
      }
      return res.status(201).json(dto);
    } catch (err) {
      return next(err);
    }
  }

  async update(req, res, next) {
    try {
      const targetUsername = req.params.id;
      const actorId = req.user ? req.user.id_user : null;
      const { nomor_induk, nama_lengkap, email, role, is_active, course_assignments } = req.body || {};

      if (!nomor_induk || !nama_lengkap || !email || !role) {
        throw new AppError(400, 'Nomor induk, nama lengkap, email, dan role wajib diisi.');
      }
      assertValidRole(role);
      const { nomorInduk: cleanNomorInduk, namaLengkap: cleanNama, email: cleanEmail } =
        assertUserFieldConstraints(role, { nomor_induk, nama_lengkap, email });

      if (actorId && String(actorId) === String(targetUsername) && is_active === false) {
        throw new AppError(400, 'Admin tidak dapat menonaktifkan akunnya sendiri yang sedang aktif.');
      }

      const existing = await this.models.User.findByPk(targetUsername, { include: PROFILE_INCLUDES });
      if (!existing) {
        throw new AppError(404, 'Pengguna tidak ditemukan.');
      }

      await this._assertEmailAvailableAcrossTables(cleanEmail, existing.username);
      const targetStatus = toDbStatus(role);
      if (existing.status !== targetStatus) {
        throw new AppError(400, 'Role pengguna tidak dapat diubah setelah akun dibuat.');
      }
      const nextActive = is_active === undefined ? existing.is_active : Boolean(is_active);
      const shouldSyncDosenCourses =
        targetStatus === 'dosen' && Array.isArray(course_assignments);
      const normalizedAssignments = shouldSyncDosenCourses
        ? await this._normalizeCourseAssignmentsList('dosen', { course_assignments })
        : null;
      const previousNidn = existing.dosenProfile?.nidn || cleanNomorInduk;

      await this.models.sequelize.transaction(async (transaction) => {
        await existing.update({ is_active: nextActive }, { transaction });
        if (targetStatus === 'admin') {
          await this.models.Admin.update(
            { nik: cleanNomorInduk, namaadmin: cleanNama, email: cleanEmail },
            { where: { username: existing.username }, transaction }
          );
        } else if (targetStatus === 'dosen') {
          await this.models.Dosen.update(
            { nidn: cleanNomorInduk, namadosen: cleanNama, email: cleanEmail },
            { where: { username: existing.username }, transaction }
          );
          if (shouldSyncDosenCourses) {
            await this._applyDosenCourseAssignments(cleanNomorInduk, normalizedAssignments, {
              replaceExisting: true,
              existingNidn: previousNidn,
              transaction,
            });
          }
        } else {
          await this.models.Mahasiswa.update(
            { nim: cleanNomorInduk, namamhs: cleanNama, email: cleanEmail },
            { where: { username: existing.username }, transaction }
          );
        }
      });

      const updated = await this.models.User.findByPk(existing.username, { include: PROFILE_INCLUDES });
      const dto = toUserDto(updated);
      this.realtimeHub?.publish('users_updated', { id_user: dto.id_user });
      if (shouldSyncDosenCourses) {
        this.realtimeHub?.publish('courses_updated', { id_user: dto.id_user });
      }
      return res.json(dto);
    } catch (err) {
      return next(err);
    }
  }

  async importCsv(req, res, next) {
    try {
      const { csv_text, default_role = null } = req.body || {};
      if (!csv_text || typeof csv_text !== 'string' || !csv_text.trim()) {
        throw new AppError(400, 'Isi CSV tidak boleh kosong.');
      }

      const fallbackRole = default_role ? String(default_role).trim().toUpperCase() : null;
      if (fallbackRole && !['DOSEN', 'MAHASISWA'].includes(fallbackRole)) {
        throw new AppError(400, 'default_role hanya boleh DOSEN atau MAHASISWA.');
      }

      const rows = this._parseCsvText(csv_text);
      if (rows.length > 500) {
        throw new AppError(400, 'Maksimal 500 baris per import CSV.');
      }

      let createdUsers = 0;
      const reusedUsersSet = new Set();
      let assignedCourses = 0;
      let assignedKrs = 0;
      const errors = [];

      for (const { rowNumber, data } of rows) {
        try {
          const rawRole = String(data.role || fallbackRole || '').trim().toUpperCase();
          if (!['DOSEN', 'MAHASISWA'].includes(rawRole)) {
            throw new AppError(400, 'Kolom role wajib DOSEN atau MAHASISWA.');
          }
          const dbStatus = toDbStatus(rawRole);
          const rawNomorInduk = data.nomor_induk || data.nidn || data.nim || '';
          const rawNama = data.nama_lengkap || data.nama || '';
          const rawEmail = data.email || '';
          const rawPassword = data.password || data.kata_sandi || '';
          const rawKodeMk = data.kode_mk || data.kodemk || '';
          const rawNamaMk = data.nama_mk || data.namamk || '';
          const rawSemester = data.semester || '';
          const rawKelas = data.kelas || '';

          const { nomorInduk: cleanNomorInduk, namaLengkap: cleanNama, email: cleanEmail } =
            assertUserFieldConstraints(rawRole, {
              nomor_induk: rawNomorInduk,
              nama_lengkap: rawNama,
              email: rawEmail,
            });

          let existingUser = await this.models.User.findByPk(cleanNomorInduk, {
            include: PROFILE_INCLUDES,
          });
          if (!existingUser) {
            if (dbStatus === 'dosen' && this.models.Dosen?.findByPk) {
              const prof = await this.models.Dosen.findByPk(cleanNomorInduk);
              if (prof?.username) {
                existingUser = await this.models.User.findByPk(prof.username, {
                  include: PROFILE_INCLUDES,
                });
              }
            } else if (dbStatus === 'mhs' && this.models.Mahasiswa?.findByPk) {
              const prof = await this.models.Mahasiswa.findByPk(cleanNomorInduk);
              if (prof?.username) {
                existingUser = await this.models.User.findByPk(prof.username, {
                  include: PROFILE_INCLUDES,
                });
              }
            }
          }

          const courseAssign =
            rawKodeMk || rawNamaMk
              ? await this._normalizeInitialCourseAssignment(dbStatus, {
                  kode_mk: rawKodeMk,
                  nama_mk: rawNamaMk,
                  semester: rawSemester,
                  kelas: rawKelas,
                })
              : null;

          if (existingUser) {
            if (existingUser.status !== dbStatus) {
              throw new AppError(409, `Nomor induk ${cleanNomorInduk} sudah terdaftar dengan role berbeda.`);
            }
            reusedUsersSet.add(existingUser.username);
            if (courseAssign) {
              if (dbStatus === 'dosen') {
                await this._applyDosenCourseAssignments(cleanNomorInduk, [courseAssign]);
                assignedCourses += 1;
              } else {
                await this._applyMahasiswaKrsAssignments(cleanNomorInduk, [courseAssign]);
                assignedKrs += 1;
              }
            }
          } else {
            const cleanPassword = assertValidPassword(rawPassword, 'Kata sandi');
            await this._assertEmailAvailableAcrossTables(cleanEmail);
            const hashedPass = await this.passwordHasher.hash(cleanPassword);

            if (dbStatus === 'dosen' && this._hasRawQuery()) {
              await this.models.sequelize.query(
                'CALL sp_tambah_dosen(:username, :pass, :nidn, :namadosen, :email, :kodemk, :namamk, :semester, :kelas)',
                {
                  replacements: {
                    username: cleanNomorInduk,
                    pass: hashedPass,
                    nidn: cleanNomorInduk,
                    namadosen: cleanNama,
                    email: cleanEmail,
                    kodemk: courseAssign?.kodemk ?? null,
                    namamk: courseAssign?.namamk ?? null,
                    semester: courseAssign?.semester ?? '1',
                    kelas: courseAssign?.kelas ?? null,
                  },
                }
              );
            } else if (dbStatus === 'mhs' && this._hasRawQuery()) {
              await this.models.sequelize.query(
                'CALL sp_tambah_mahasiswa(:username, :pass, :nim, :namamhs, :email, :kodemk, :namamk, :kelas)',
                {
                  replacements: {
                    username: cleanNomorInduk,
                    pass: hashedPass,
                    nim: cleanNomorInduk,
                    namamhs: cleanNama,
                    email: cleanEmail,
                    kodemk: courseAssign?.kodemk ?? null,
                    namamk: courseAssign?.namamk ?? null,
                    kelas: courseAssign?.kelas ?? null,
                  },
                }
              );
            } else {
              await this.models.sequelize.transaction(async (transaction) => {
                await this.models.User.create(
                  { username: cleanNomorInduk, pass: hashedPass, status: dbStatus, is_active: true },
                  { transaction }
                );
                await this._createRoleProfile(
                  dbStatus,
                  {
                    username: cleanNomorInduk,
                    nomorInduk: cleanNomorInduk,
                    namaLengkap: cleanNama,
                    email: cleanEmail,
                  },
                  transaction
                );
                if (courseAssign) {
                  if (dbStatus === 'dosen') {
                    await this._applyDosenCourseAssignments(cleanNomorInduk, [courseAssign], { transaction });
                  } else {
                    await this._applyMahasiswaKrsAssignments(cleanNomorInduk, [courseAssign], { transaction });
                  }
                }
              });
            }

            createdUsers += 1;
            if (courseAssign) {
              if (dbStatus === 'dosen') assignedCourses += 1;
              else assignedKrs += 1;
            }
          }
        } catch (rowErr) {
          errors.push({
            row: rowNumber,
            message: rowErr?.message || 'Baris tidak valid.',
          });
        }
      }

      if (createdUsers > 0 || reusedUsersSet.size > 0) {
        this.realtimeHub?.publish('users_updated', { source: 'csv_import' });
      }
      if (assignedCourses > 0 || assignedKrs > 0) {
        this.realtimeHub?.publish('courses_updated', { source: 'csv_import' });
      }

      return res.json({
        created_users: createdUsers,
        reused_users: reusedUsersSet.size,
        assigned_courses: assignedCourses,
        assigned_krs: assignedKrs,
        failed_rows: errors.length,
        errors,
      });
    } catch (err) {
      return next(err);
    }
  }

  async toggleStatus(req, res, next) {
    try {
      const targetUsername = req.params.id;
      const actorId = req.user ? req.user.id_user : null;
      const existing = await this.models.User.findByPk(targetUsername, { include: PROFILE_INCLUDES });
      if (!existing) {
        throw new AppError(404, 'Pengguna tidak ditemukan.');
      }

      const nextActive = req.body && req.body.is_active !== undefined
        ? Boolean(req.body.is_active)
        : !existing.is_active;

      if (actorId && String(actorId) === String(targetUsername) && !nextActive) {
        throw new AppError(400, 'Admin tidak dapat menonaktifkan akunnya sendiri yang sedang aktif.');
      }

      if (!nextActive && this._hasRawQuery()) {
        if (existing.status === 'mhs' && existing.mahasiswaProfile?.nim) {
          await this.models.sequelize.query('CALL sp_nonaktifkan_mahasiswa(:nim)', {
            replacements: { nim: existing.mahasiswaProfile.nim },
          });
        } else {
          await this.models.sequelize.query('CALL sp_nonaktifkan_user(:username)', {
            replacements: { username: existing.username },
          });
        }
        existing.is_active = false;
      } else {
        await existing.update({ is_active: nextActive });
      }

      const dto = toUserDto(existing);
      this.realtimeHub?.publish('users_updated', { id_user: dto.id_user });
      return res.json(dto);
    } catch (err) {
      return next(err);
    }
  }

  async resetPassword(req, res, next) {
    try {
      const { new_password } = req.body || {};
      const cleanPassword = assertValidPassword(new_password, 'Kata sandi baru');

      const hashedPass = await this.passwordHasher.hash(cleanPassword);
      const [affected] = await this.models.User.update(
        { pass: hashedPass },
        { where: { username: req.params.id } }
      );
      if (!affected) {
        throw new AppError(404, 'Pengguna tidak ditemukan.');
      }

      this.realtimeHub?.publish('users_updated', { id_user: String(req.params.id) });
      return res.json({ message: 'Kata sandi pengguna berhasil direset.' });
    } catch (err) {
      return next(err);
    }
  }

  async remove(req, res, next) {
    try {
      const actorUserId = req.user.id_user;
      const targetUsername = req.params.id;

      if (String(actorUserId) === String(targetUsername)) {
        throw new AppError(400, 'Admin tidak dapat menghapus akunnya sendiri yang sedang aktif.');
      }

      const existing = await this.models.User.findByPk(targetUsername, { include: PROFILE_INCLUDES });
      if (!existing) {
        throw new AppError(404, 'Pengguna tidak ditemukan.');
      }

      // Untuk Mahasiswa, penghapusan profil memicu Trigger trg_prevent_delete_mahasiswa di PostgreSQL.
      await this.models.sequelize.transaction(async (transaction) => {
        await this._deleteRoleProfiles(existing.username, transaction);
        await this.models.User.destroy({ where: { username: existing.username }, transaction });
      });
      this.realtimeHub?.publish('users_updated', { id_user: String(targetUsername) });

      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  }
}

module.exports = UserController;
