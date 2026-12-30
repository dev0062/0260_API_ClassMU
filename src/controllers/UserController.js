const { Op, QueryTypes } = require('sequelize');
const AppError = require('../utils/AppError');
const { assertSemesterInActiveTerm } = require('../utils/srsRules');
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

  async _normalizeInitialCourseAssignment(dbStatus, { kode_mk, nama_mk, semester, kelas }) {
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
            const clash = await this.models.sequelize.query(
              'SELECT 1 FROM matakuliah WHERE UPPER(kodemk) = :kodemk LIMIT 1',
              { replacements: { kodemk: resolvedKodeMk }, type: QueryTypes.SELECT }
            );
            if (clash.length === 0) break;
            seq += 1;
            resolvedKodeMk = `MK${String(seq).padStart(3, '0')}`;
          }
        }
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
        kode_mk,
        nama_mk,
        semester,
        kelas,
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
      const courseAssign = await this._normalizeInitialCourseAssignment(dbStatus, {
        kode_mk,
        nama_mk,
        semester,
        kelas,
      });
      const hashedPass = await this.passwordHasher.hash(cleanPassword);
      const cleanUsername = String(username || cleanNomorInduk).trim();

      if (dbStatus === 'dosen' && this._hasRawQuery()) {
        await this.models.sequelize.query(
          'CALL sp_tambah_dosen(:username, :pass, :nidn, :namadosen, :email, :kodemk, :namamk, :semester, :kelas)',
          {
            replacements: {
              username: cleanUsername,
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
        if (is_active === false) {
          await this.models.sequelize.query('CALL sp_nonaktifkan_user(:username)', {
            replacements: { username: cleanUsername },
          });
        }
      } else if (dbStatus === 'mhs' && this._hasRawQuery()) {
        await this.models.sequelize.query(
          'CALL sp_tambah_mahasiswa(:username, :pass, :nim, :namamhs, :email, :kodemk, :namamk, :kelas)',
          {
            replacements: {
              username: cleanUsername,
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
        if (is_active === false) {
          await this.models.sequelize.query('CALL sp_nonaktifkan_mahasiswa(:nim)', {
            replacements: { nim: cleanNomorInduk },
          });
        }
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
        });
      }

      const fullUser = await this.models.User.findByPk(cleanUsername, { include: PROFILE_INCLUDES });
      const dto = toUserDto(fullUser);
      this.realtimeHub?.publish('users_updated', { id_user: dto.id_user });
      if (courseAssign) {
        this.realtimeHub?.publish('courses_updated', { kode_mk: courseAssign.kodemk || '' });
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
      const { nomor_induk, nama_lengkap, email, role, is_active } = req.body || {};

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
      return res.json(dto);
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
