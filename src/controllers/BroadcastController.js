const fs = require('node:fs/promises');
const path = require('node:path');
const { Op, QueryTypes } = require('sequelize');
const AppError = require('../utils/AppError');
const { UPLOAD_DIR } = require('../middleware/uploadMiddleware');
const {
  USER_ROLES,
  ALLOWED_CATEGORIES,
  ALLOWED_REACTIONS,
  assertSemesterInActiveTerm,
  resolveActiveSemesterKrsRows,
} = require('../utils/srsRules');
const {
  assertValidBroadcastPayload,
  assertPositiveIntId,
  assertSafeAttachmentUri,
  normalizePagination,
} = require('../utils/srsValidators');
const { toBroadcastDto } = require('../utils/dtoMapper');
const ReactionStore = require('../utils/reactionStore');

/**
 * Controller Pengumuman Broadcast (7-tabel PostgreSQL):
 * - list() & detail() membaca dari View `v_broadcast_lengkap` & `v_krs_mahasiswa`
 * - create() memanggil Stored Procedure `sp_kirim_broadcast` dengan target `kelas`
 * - update() memicu Trigger `trg_mark_broadcast_edited`
 * - toggleReaction() menyimpan reaksi emoji in-memory (ReactionStore) + SSE real-time tanpa menambah tabel DB
 */
class BroadcastController {
  constructor({ models, notificationService = null, realtimeHub = null, reactionStore = null }) {
    this.models = models;
    this.notificationService = notificationService;
    this.realtimeHub = realtimeHub;
    this.reactionStore = reactionStore || new ReactionStore();
    this.list = this.list.bind(this);
    this.detail = this.detail.bind(this);
    this.create = this.create.bind(this);
    this.update = this.update.bind(this);
    this.remove = this.remove.bind(this);
    this.markRead = this.markRead.bind(this);
    this.toggleReaction = this.toggleReaction.bind(this);
  }

  _hasRawQuery() {
    return typeof this.models?.sequelize?.query === 'function';
  }

  _buildFilterWhere({ id_mk, kategori, search }) {
    const where = {};
    if (id_mk) where.kodemk = String(id_mk).trim();
    if (kategori) where.kategori = kategori;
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
      { model: MataKuliah, as: 'mataKuliah', attributes: ['kodemk', 'namamk', 'semester'], required: true },
      { model: Dosen, as: 'dosen', attributes: ['nidn', 'username', 'namadosen'], required: true },
    ];
  }

  _normalizeTargetKelas(rawKelas) {
    const clean = String(rawKelas || '').trim().toUpperCase();
    if (!clean || clean === 'SEMUA' || clean === 'ALL') {
      throw new AppError(400, 'Kelas tujuan wajib dipilih secara spesifik (tidak boleh Semua Kelas).');
    }
    if (!/^[A-Z]{1,2}$/.test(clean)) {
      throw new AppError(400, 'Format kelas tidak valid (1–2 huruf kapital, contoh: A, B, AA).');
    }
    return clean;
  }

  async _assertCourseClassAllowed(kodemk, targetKelas, nidn = null) {
    let activeClasses = null;
    if (this._hasRawQuery()) {
      const krsSql = nidn
        ? 'SELECT DISTINCT UPPER(kelas) AS kelas FROM v_krs_mahasiswa WHERE kodemk = :kodemk AND nidn = :nidn'
        : 'SELECT DISTINCT UPPER(kelas) AS kelas FROM v_krs_mahasiswa WHERE kodemk = :kodemk';
      const mkSql = nidn
        ? 'SELECT kelas FROM matakuliah WHERE kodemk = :kodemk AND nidn = :nidn LIMIT 1'
        : 'SELECT kelas FROM matakuliah WHERE kodemk = :kodemk LIMIT 1';
      const replacements = { kodemk: String(kodemk), ...(nidn ? { nidn: String(nidn) } : {}) };
      const [krsRows, mkRows] = await Promise.all([
        this.models.sequelize.query(krsSql, { replacements, type: QueryTypes.SELECT }),
        this.models.sequelize.query(mkSql, { replacements, type: QueryTypes.SELECT }),
      ]);
      activeClasses = new Set();
      for (const r of krsRows) {
        const k = String(r.kelas || '').trim().toUpperCase();
        if (k) activeClasses.add(k);
      }
      for (const m of mkRows) {
        for (const k of String(m.kelas || '').split(',')) {
          const clean = k.trim().toUpperCase();
          if (clean) activeClasses.add(clean);
        }
      }
    } else if (this.models?.Krs?.findAll) {
      const rows = await this.models.Krs.findAll({
        where: { kodemk: String(kodemk) },
        attributes: ['kelas'],
      });
      activeClasses = new Set(rows.map((r) => String(r.kelas || '').trim().toUpperCase()).filter(Boolean));
      if (this.models?.MataKuliah?.findByPk) {
        const mk = await this.models.MataKuliah.findByPk(String(kodemk));
        for (const k of String(mk?.kelas || '').split(',')) {
          const clean = k.trim().toUpperCase();
          if (clean) activeClasses.add(clean);
        }
      }
    }

    if (activeClasses !== null && !activeClasses.has(targetKelas)) {
      throw new AppError(
        403,
        `Anda tidak mengampu kelas ${targetKelas} pada mata kuliah ${kodemk}.`
      );
    }
  }

  _matchesMahasiswaKelas(broadcastKelas, allowedKelasSet) {
    const target = String(broadcastKelas || 'ALL').trim().toUpperCase();
    if (!target || target === 'ALL') return true;
    if (!allowedKelasSet || allowedKelasSet.size === 0) return false;
    return allowedKelasSet.has(target);
  }

  _mapViewRowToDto(row, dosenUsername = null, fallbackKelas = '') {
    const broadcastId = String(row.broadcastid);
    const resolvedKelas = row.kelas || fallbackKelas || 'ALL';
    return {
      id_pengumuman: broadcastId,
      id_mk: String(row.kodemk),
      kode_mk: String(row.kodemk),
      nama_mk: String(row.namamk || ''),
      kelas: String(resolvedKelas),
      id_dosen: String(dosenUsername || row.dosen_username || row.nidn || ''),
      nama_dosen: String(row.namadosen || ''),
      judul: row.judul,
      isi_pesan: row.isi_pesan,
      kategori: row.kategori,
      created_at: row.created_at,
      updated_at: row.updated_at || null,
      attachment_uri: row.attachment_uri || null,
      attachment_name: row.attachment_name || null,
      is_read: false,
      read_at: null,
      reactions_by_user: this.reactionStore.getMap(broadcastId),
    };
  }

  async _deleteLocalUploadIfUnused(attachmentUri, excludeBroadcastId = null) {
    const uri = String(attachmentUri || '').trim();
    if (!uri.startsWith('/api/uploads/')) return;
    const safeName = path.basename(uri.slice('/api/uploads/'.length));
    if (!safeName || safeName.includes('..')) return;
    try {
      if (typeof this.models?.InfoBroadcast?.count === 'function') {
        const where = { attachment_uri: uri };
        if (excludeBroadcastId !== null && excludeBroadcastId !== undefined) {
          where.broadcastid = { [Op.ne]: excludeBroadcastId };
        }
        const stillUsed = await this.models.InfoBroadcast.count({ where });
        if (stillUsed > 0) return;
      }
      await fs.unlink(path.join(UPLOAD_DIR, safeName));
    } catch (_err) {
      // Abaikan jika file sudah tidak ada di disk lokal atau berjalan di serverless memoryStorage
    }
  }

  _resolveAttachmentFromRequest(req, fallbackUri = null, fallbackName = null) {
    if (req.file) {
      const uri = req.file.filename
        ? `/api/uploads/${req.file.filename}`
        : `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;
      return {
        attachment_uri: uri,
        attachment_name: req.file.originalname || req.file.filename || 'lampiran.jpg',
      };
    }
    const bodyUri = req.body?.attachment_uri;
    const bodyName = req.body?.attachment_name;
    if (bodyUri === null || bodyUri === '') {
      return { attachment_uri: null, attachment_name: null };
    }
    const safeUri = bodyUri !== undefined ? assertSafeAttachmentUri(bodyUri) : fallbackUri;
    return {
      attachment_uri: safeUri,
      attachment_name: bodyName !== undefined ? (bodyName ? String(bodyName).trim().slice(0, 120) : null) : fallbackName,
    };
  }

  async _getActiveEnrolledKrsForMahasiswa(username, requestedSemester = null) {
    const mhs = await this.models.Mahasiswa.findOne({ where: { username } });
    if (!mhs) return [];

    if (this._hasRawQuery()) {
      const rows = await this.models.sequelize.query(
        'SELECT kodemk, semester, kelas FROM v_krs_mahasiswa WHERE nim = :nim',
        { replacements: { nim: mhs.nim }, type: QueryTypes.SELECT }
      );
      return resolveActiveSemesterKrsRows(rows, requestedSemester || process.env.ACTIVE_SEMESTER);
    }

    const krsRows = await this.models.Krs.findAll({
      where: { nim: mhs.nim },
      include: this.models.MataKuliah
        ? [{ model: this.models.MataKuliah, as: 'mataKuliah', attributes: ['kodemk', 'semester'], required: false }]
        : [],
    });
    const normalized = krsRows.map((r) => ({
      kodemk: r.kodemk,
      semester: r.mataKuliah?.semester || r.semester || '',
      kelas: r.kelas || '',
    }));
    return resolveActiveSemesterKrsRows(normalized, requestedSemester || process.env.ACTIVE_SEMESTER);
  }

  _buildAllowedKelasMap(activeKrs) {
    const map = new Map();
    for (const entry of activeKrs) {
      const key = String(entry.kodemk);
      if (!map.has(key)) map.set(key, new Set());
      if (entry.kelas) map.get(key).add(String(entry.kelas).trim().toUpperCase());
    }
    return map;
  }

  async list(req, res, next) {
    try {
      const actor = req.user;
      const { search = '', id_mk = null, kategori = null, page, limit } = req.query || {};
      if (kategori && !ALLOWED_CATEGORIES.includes(kategori)) {
        throw new AppError(400, 'Filter kategori tidak valid.');
      }

      const pagination = normalizePagination({ page, limit });

      if (actor.role === USER_ROLES.DOSEN) {
        const dosen = await this.models.Dosen.findOne({ where: { username: actor.id_user } });
        if (!dosen) return res.json([]);

        if (this._hasRawQuery()) {
          const clauses = ['v.nidn = :nidn'];
          const replacements = { nidn: dosen.nidn, limit: pagination.limit, offset: pagination.offset };
          if (id_mk) {
            clauses.push('v.kodemk = :kodemk');
            replacements.kodemk = String(id_mk).trim();
          }
          if (kategori) {
            clauses.push('v.kategori = :kategori');
            replacements.kategori = kategori;
          }
          if (search && String(search).trim()) {
            clauses.push('(v.judul ILIKE :pattern OR v.isi_pesan ILIKE :pattern)');
            replacements.pattern = `%${String(search).trim()}%`;
          }
          const rows = await this.models.sequelize.query(
            `SELECT v.*, d.username AS dosen_username
             FROM v_broadcast_lengkap v
             JOIN dosen d ON d.nidn = v.nidn
             WHERE ${clauses.join(' AND ')}
             ORDER BY v.created_at DESC
             LIMIT :limit OFFSET :offset`,
            { replacements, type: QueryTypes.SELECT }
          );
          return res.json(rows.map((r) => this._mapViewRowToDto(r, r.dosen_username)));
        }

        const filterWhere = this._buildFilterWhere({ id_mk, kategori, search });
        const rows = await this.models.InfoBroadcast.findAll({
          where: { nidn: dosen.nidn, ...filterWhere },
          include: this._broadcastIncludes(),
          order: [['created_at', 'DESC']],
          limit: pagination.limit,
          offset: pagination.offset,
        });
        return res.json(
          rows.map((r) => toBroadcastDto(r, this.reactionStore.getMap(r.broadcastid)))
        );
      }

      if (actor.role === USER_ROLES.MAHASISWA) {
        const activeKrs = await this._getActiveEnrolledKrsForMahasiswa(actor.id_user, req.query?.semester);
        const allowedKelasByMk = this._buildAllowedKelasMap(activeKrs);
        const enrolledKodeMks = [...allowedKelasByMk.keys()];

        if (enrolledKodeMks.length === 0) return res.json([]);
        if (id_mk && !enrolledKodeMks.includes(String(id_mk).trim())) return res.json([]);

        const targetKodeMks = id_mk ? [String(id_mk).trim()] : enrolledKodeMks;

        if (this._hasRawQuery()) {
          const clauses = ['v.kodemk IN (:kodeMks)'];
          const replacements = { kodeMks: targetKodeMks };
          if (kategori) {
            clauses.push('v.kategori = :kategori');
            replacements.kategori = kategori;
          }
          if (search && String(search).trim()) {
            clauses.push('(v.judul ILIKE :pattern OR v.isi_pesan ILIKE :pattern)');
            replacements.pattern = `%${String(search).trim()}%`;
          }
          const rows = await this.models.sequelize.query(
            `SELECT v.*, d.username AS dosen_username
             FROM v_broadcast_lengkap v
             JOIN dosen d ON d.nidn = v.nidn
             WHERE ${clauses.join(' AND ')}
             ORDER BY v.created_at DESC`,
            { replacements, type: QueryTypes.SELECT }
          );
          const matchingClass = rows.filter((r) =>
            this._matchesMahasiswaKelas(r.kelas, allowedKelasByMk.get(String(r.kodemk)))
          );
          const sliced = matchingClass.slice(pagination.offset, pagination.offset + pagination.limit);
          return res.json(
            sliced.map((r) => this._mapViewRowToDto(r, r.dosen_username))
          );
        }

        const filterWhere = this._buildFilterWhere({ id_mk, kategori, search });
        const rows = await this.models.InfoBroadcast.findAll({
          where: {
            ...filterWhere,
            kodemk: id_mk ? String(id_mk).trim() : { [Op.in]: enrolledKodeMks },
          },
          include: this._broadcastIncludes(),
          order: [['created_at', 'DESC']],
        });
        const matchingClass = rows.filter((r) =>
          this._matchesMahasiswaKelas(r.kelas, allowedKelasByMk.get(String(r.kodemk)))
        );
        const sliced = matchingClass.slice(pagination.offset, pagination.offset + pagination.limit);
        return res.json(
          sliced.map((r) => toBroadcastDto(r, this.reactionStore.getMap(r.broadcastid)))
        );
      }

      throw new AppError(403, 'Admin tidak memiliki akses ke modul broadcast perkuliahan.');
    } catch (err) {
      return next(err);
    }
  }

  async detail(req, res, next) {
    try {
      const actor = req.user;
      const broadcastId = assertPositiveIntId(req.params.id, 'ID broadcast');
      if (actor.role !== USER_ROLES.DOSEN && actor.role !== USER_ROLES.MAHASISWA) {
        throw new AppError(403, 'Admin tidak memiliki akses ke detail broadcast perkuliahan.');
      }

      if (actor.role === USER_ROLES.DOSEN) {
        const dosen = await this.models.Dosen.findOne({ where: { username: actor.id_user } });
        if (!dosen) throw new AppError(404, 'Pesan broadcast tidak ditemukan.');

        if (this._hasRawQuery()) {
          const rows = await this.models.sequelize.query(
            `SELECT v.*, d.username AS dosen_username
             FROM v_broadcast_lengkap v
             JOIN dosen d ON d.nidn = v.nidn
             WHERE v.broadcastid = :id AND v.nidn = :nidn LIMIT 1`,
            { replacements: { id: Number(broadcastId), nidn: dosen.nidn }, type: QueryTypes.SELECT }
          );
          if (rows.length === 0) throw new AppError(404, 'Pesan broadcast tidak ditemukan.');
          return res.json(this._mapViewRowToDto(rows[0], rows[0].dosen_username));
        }

        const row = await this.models.InfoBroadcast.findOne({
          where: { broadcastid: broadcastId, nidn: dosen.nidn },
          include: this._broadcastIncludes(),
        });
        if (!row) throw new AppError(404, 'Pesan broadcast tidak ditemukan.');
        return res.json(toBroadcastDto(row, this.reactionStore.getMap(row.broadcastid)));
      }

      const activeKrs = await this._getActiveEnrolledKrsForMahasiswa(actor.id_user, req.query?.semester);
      const allowedKelasByMk = this._buildAllowedKelasMap(activeKrs);
      const enrolledKodeMks = [...allowedKelasByMk.keys()];
      if (enrolledKodeMks.length === 0) throw new AppError(404, 'Pesan broadcast tidak ditemukan.');

      if (this._hasRawQuery()) {
        const rows = await this.models.sequelize.query(
          `SELECT v.*, d.username AS dosen_username
           FROM v_broadcast_lengkap v
           JOIN dosen d ON d.nidn = v.nidn
           WHERE v.broadcastid = :id AND v.kodemk IN (:kodeMks) LIMIT 1`,
          { replacements: { id: Number(broadcastId), kodeMks: enrolledKodeMks }, type: QueryTypes.SELECT }
        );
        if (rows.length === 0) throw new AppError(404, 'Pesan broadcast tidak ditemukan.');
        const r = rows[0];
        if (!this._matchesMahasiswaKelas(r.kelas, allowedKelasByMk.get(String(r.kodemk)))) {
          throw new AppError(404, 'Pesan broadcast tidak ditemukan.');
        }
        return res.json(this._mapViewRowToDto(r, r.dosen_username));
      }

      const row = await this.models.InfoBroadcast.findOne({
        where: { broadcastid: broadcastId, kodemk: { [Op.in]: enrolledKodeMks } },
        include: this._broadcastIncludes(),
      });
      if (!row || !this._matchesMahasiswaKelas(row.kelas, allowedKelasByMk.get(String(row.kodemk)))) {
        throw new AppError(404, 'Pesan broadcast tidak ditemukan.');
      }
      return res.json(toBroadcastDto(row, this.reactionStore.getMap(row.broadcastid)));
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

      const { id_mk, kode_mk, kelas, kategori = 'UMUM', judul, isi_pesan } = req.body || {};
      const cleanKodeMk = String(kode_mk || id_mk || '').trim();
      if (!cleanKodeMk) {
        throw new AppError(400, 'Mata kuliah wajib dipilih.');
      }
      const cleanKelas = this._normalizeTargetKelas(kelas);
      const validated = assertValidBroadcastPayload({ judul, isi_pesan, kategori });

      const dosen = await this.models.Dosen.findOne({ where: { username: actor.id_user } });
      if (!dosen) {
        throw new AppError(403, 'Anda tidak mengampu mata kuliah tersebut.');
      }
      const ownedCourse = await this.models.MataKuliah.findOne({
        where: { kodemk: cleanKodeMk, nidn: dosen.nidn },
      });
      if (!ownedCourse) {
        throw new AppError(403, 'Anda tidak mengampu mata kuliah tersebut.');
      }
      assertSemesterInActiveTerm(ownedCourse.semester);
      await this._assertCourseClassAllowed(ownedCourse.kodemk, cleanKelas, dosen.nidn);

      const attachment = this._resolveAttachmentFromRequest(req);
      let dto;

      if (this._hasRawQuery()) {
        await this.models.sequelize.query(
          'CALL sp_kirim_broadcast(:nidn, :kodemk, :judul, :isi_pesan, :kategori, :kelas)',
          {
            replacements: {
              nidn: dosen.nidn,
              kodemk: ownedCourse.kodemk,
              judul: validated.judul,
              isi_pesan: validated.isi_pesan,
              kategori: validated.kategori,
              kelas: cleanKelas,
            },
          }
        );

        const latestRows = await this.models.sequelize.query(
          `SELECT broadcastid FROM infobroadcast
           WHERE nidn = :nidn AND kodemk = :kodemk
           ORDER BY broadcastid DESC LIMIT 1`,
          { replacements: { nidn: dosen.nidn, kodemk: ownedCourse.kodemk }, type: QueryTypes.SELECT }
        );
        const createdId = latestRows[0]?.broadcastid;

        if (createdId && (attachment.attachment_uri || attachment.attachment_name)) {
          await this.models.InfoBroadcast.update(
            {
              attachment_uri: attachment.attachment_uri,
              attachment_name: attachment.attachment_name,
            },
            { where: { broadcastid: createdId } }
          );
        }

        const viewRows = await this.models.sequelize.query(
          `SELECT v.*, d.username AS dosen_username
           FROM v_broadcast_lengkap v
           JOIN dosen d ON d.nidn = v.nidn
           WHERE v.broadcastid = :id LIMIT 1`,
          { replacements: { id: createdId }, type: QueryTypes.SELECT }
        );
        dto = this._mapViewRowToDto(viewRows[0], dosen.username, cleanKelas);
      } else {
        const created = await this.models.InfoBroadcast.create({
          nidn: dosen.nidn,
          kodemk: ownedCourse.kodemk,
          kelas: cleanKelas,
          judul: validated.judul,
          isi_pesan: validated.isi_pesan,
          kategori: validated.kategori,
          attachment_uri: attachment.attachment_uri,
          attachment_name: attachment.attachment_name,
          updated_at: null,
        });

        dto = toBroadcastDto(
          {
            ...created.get({ plain: true }),
            mataKuliah: ownedCourse.get ? ownedCourse.get({ plain: true }) : ownedCourse,
            dosen: dosen.get ? dosen.get({ plain: true }) : dosen,
          },
          {}
        );
      }

      if (this.notificationService) {
        await this.notificationService.sendCourseBroadcastNotification(dto);
      }
      this.realtimeHub?.publish('broadcast_created', { id_pengumuman: dto.id_pengumuman });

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

      const broadcastId = assertPositiveIntId(req.params.id, 'ID broadcast');
      const { id_mk, kode_mk, kelas, kategori = 'UMUM', judul, isi_pesan } = req.body || {};
      const nextKodeMk = kode_mk || id_mk ? String(kode_mk || id_mk).trim() : null;
      const validated = assertValidBroadcastPayload({ judul, isi_pesan, kategori });

      const dosen = await this.models.Dosen.findOne({ where: { username: actor.id_user } });
      if (!dosen) throw new AppError(404, 'Pesan broadcast tidak ditemukan.');

      const existing = await this.models.InfoBroadcast.findOne({
        where: { broadcastid: broadcastId, nidn: dosen.nidn },
      });
      if (!existing) throw new AppError(404, 'Pesan broadcast tidak ditemukan.');

      let targetCourse = null;
      if (nextKodeMk && nextKodeMk !== String(existing.kodemk)) {
        targetCourse = await this.models.MataKuliah.findOne({
          where: { kodemk: nextKodeMk, nidn: dosen.nidn },
        });
        if (!targetCourse) {
          throw new AppError(403, 'Anda tidak mengampu mata kuliah tersebut.');
        }
      } else if (this.models?.MataKuliah?.findByPk) {
        targetCourse = await this.models.MataKuliah.findByPk(String(existing.kodemk));
      }
      if (targetCourse?.semester) {
        assertSemesterInActiveTerm(targetCourse.semester);
      }

      const nextKelas = this._normalizeTargetKelas(kelas !== undefined ? kelas : existing.kelas);
      const previousKodeMk = String(existing.kodemk);
      const previousKelas = String(existing.kelas || '').trim().toUpperCase();
      const finalKodeMk = nextKodeMk || previousKodeMk;
      await this._assertCourseClassAllowed(finalKodeMk, nextKelas, dosen.nidn);

      const previousAttachmentUri = existing.attachment_uri;
      const attachment = this._resolveAttachmentFromRequest(
        req,
        existing.attachment_uri,
        existing.attachment_name
      );

      await existing.update({
        ...(nextKodeMk ? { kodemk: nextKodeMk } : {}),
        kelas: nextKelas,
        kategori: validated.kategori,
        judul: validated.judul,
        isi_pesan: validated.isi_pesan,
        attachment_uri: attachment.attachment_uri,
        attachment_name: attachment.attachment_name,
      });

      if (previousAttachmentUri && previousAttachmentUri !== attachment.attachment_uri) {
        await this._deleteLocalUploadIfUnused(previousAttachmentUri, existing.broadcastid);
      }

      if (finalKodeMk !== previousKodeMk || nextKelas !== previousKelas) {
        const allowedUsernames = await this._findAllowedReactorUsernames(finalKodeMk, nextKelas);
        if (allowedUsernames) {
          this.reactionStore.pruneUsers(existing.broadcastid, allowedUsernames);
        }
      }

      const refreshed = await this.models.InfoBroadcast.findByPk(existing.broadcastid, {
        include: this._broadcastIncludes(),
      });
      const dto = toBroadcastDto(refreshed, this.reactionStore.getMap(existing.broadcastid));
      this.realtimeHub?.publish('broadcast_updated', { id_pengumuman: dto.id_pengumuman });
      return res.json(dto);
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

      const broadcastId = assertPositiveIntId(req.params.id, 'ID broadcast');
      const dosen = await this.models.Dosen.findOne({ where: { username: actor.id_user } });
      if (!dosen) throw new AppError(404, 'Pesan broadcast tidak ditemukan.');

      const existing = typeof this.models.InfoBroadcast.findOne === 'function'
        ? await this.models.InfoBroadcast.findOne({
            where: { broadcastid: broadcastId, nidn: dosen.nidn },
          })
        : null;
      const deleted = await this.models.InfoBroadcast.destroy({
        where: { broadcastid: broadcastId, nidn: dosen.nidn },
      });
      if (!deleted) {
        throw new AppError(404, 'Pesan broadcast tidak ditemukan.');
      }
      if (existing?.attachment_uri) {
        await this._deleteLocalUploadIfUnused(existing.attachment_uri, broadcastId);
      }
      this.reactionStore.clearBroadcast(broadcastId);
      this.realtimeHub?.publish('broadcast_deleted', { id_pengumuman: String(broadcastId) });

      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  }

  async markRead(req, res, next) {
    try {
      if (req.user.role !== USER_ROLES.MAHASISWA) {
        throw new AppError(403, 'Hanya Mahasiswa yang dapat menandai pengumuman sudah dibaca.');
      }
      const broadcastId = assertPositiveIntId(req.params.id, 'ID broadcast');
      if (typeof this.models?.InfoBroadcast?.findByPk === 'function') {
        const exists = await this.models.InfoBroadcast.findByPk(broadcastId);
        if (!exists) {
          throw new AppError(404, 'Pesan broadcast tidak ditemukan.');
        }
      }
      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  }

  async _findAllowedReactorUsernames(kodemk, targetKelas) {
    if (!this.models?.Krs?.findAll || !this.models?.Mahasiswa) return null;
    const where = { kodemk: String(kodemk) };
    if (targetKelas && targetKelas !== 'ALL') {
      where.kelas = String(targetKelas).trim().toUpperCase();
    }
    const rows = await this.models.Krs.findAll({
      where,
      include: [{ model: this.models.Mahasiswa, as: 'mahasiswa', attributes: ['username'], required: false }],
    });
    return new Set(
      rows
        .map((r) => String(r.mahasiswa?.username || r.nim || ''))
        .filter(Boolean)
    );
  }

  async toggleReaction(req, res, next) {
    try {
      const actor = req.user;
      if (actor.role !== USER_ROLES.MAHASISWA) {
        throw new AppError(403, 'Hanya Mahasiswa yang dapat memberi reaksi pada pengumuman.');
      }

      const emoji = String(req.body?.emoji || '').trim();
      if (!ALLOWED_REACTIONS.includes(emoji)) {
        throw new AppError(400, 'Emoji reaksi tidak valid.');
      }

      const broadcastId = String(assertPositiveIntId(req.params.id, 'ID broadcast'));
      if (this.models?.InfoBroadcast?.findByPk) {
        const broadcast = await this.models.InfoBroadcast.findByPk(broadcastId);
        if (!broadcast) {
          throw new AppError(404, 'Pesan broadcast tidak ditemukan.');
        }
        if (this.models?.Mahasiswa?.findOne) {
          const activeKrs = await this._getActiveEnrolledKrsForMahasiswa(actor.id_user);
          const allowedKelasByMk = this._buildAllowedKelasMap(activeKrs);
          const allowedKelas = allowedKelasByMk.get(String(broadcast.kodemk));
          if (!allowedKelas || !this._matchesMahasiswaKelas(broadcast.kelas, allowedKelas)) {
            throw new AppError(403, 'Anda tidak terdaftar pada kelas mata kuliah pengumuman ini.');
          }
        }
      }

      const { reaction, reactionsByUser } = this.reactionStore.toggle(
        broadcastId,
        actor.id_user,
        emoji
      );
      this.realtimeHub?.publish('reaction_updated', { id_pengumuman: broadcastId });

      return res.json({
        id_pengumuman: broadcastId,
        reaction,
        reactions_by_user: reactionsByUser,
      });
    } catch (err) {
      return next(err);
    }
  }
}

module.exports = BroadcastController;
