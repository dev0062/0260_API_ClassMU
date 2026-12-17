const { Op, QueryTypes } = require('sequelize');
const AppError = require('../utils/AppError');
const {
  USER_ROLES,
  ALLOWED_CATEGORIES,
  resolveActiveSemesterKrsRows,
} = require('../utils/srsRules');
const { assertValidBroadcastPayload, normalizePagination } = require('../utils/srsValidators');
const { toBroadcastDto } = require('../utils/dtoMapper');

/**
 * Controller Pengumuman Broadcast (7-tabel PostgreSQL):
 * - list() & detail() membaca dari View `v_broadcast_lengkap` & `v_krs_mahasiswa`
 * - create() memanggil Stored Procedure `sp_kirim_broadcast` (memicu Trigger `trg_validate_broadcast_pengampu`)
 * - update() memicu Trigger `trg_mark_broadcast_edited`
 * - remove() mengizinkan Dosen menghapus broadcast miliknya
 */
class BroadcastController {
  constructor({ models, notificationService = null, realtimeHub = null }) {
    this.models = models;
    this.notificationService = notificationService;
    this.realtimeHub = realtimeHub;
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

  _mapViewRowToDto(row, dosenUsername = null, kelas = '') {
    return {
      id_pengumuman: String(row.broadcastid),
      id_mk: String(row.kodemk),
      kode_mk: String(row.kodemk),
      nama_mk: String(row.namamk || ''),
      kelas: String(kelas || row.kelas || ''),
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
      reactions_by_user: {},
    };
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
    return {
      attachment_uri: bodyUri !== undefined ? String(bodyUri) : fallbackUri,
      attachment_name: bodyName !== undefined ? (bodyName ? String(bodyName) : null) : fallbackName,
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
        return res.json(rows.map((r) => toBroadcastDto(r)));
      }

      if (actor.role === USER_ROLES.MAHASISWA) {
        const activeKrs = await this._getActiveEnrolledKrsForMahasiswa(actor.id_user, req.query?.semester);
        const enrolledKodeMks = [...new Set(activeKrs.map((entry) => String(entry.kodemk)))];
        const kelasByKodeMk = new Map(activeKrs.map((entry) => [String(entry.kodemk), entry.kelas || '']));

        if (enrolledKodeMks.length === 0) return res.json([]);
        if (id_mk && !enrolledKodeMks.includes(String(id_mk).trim())) return res.json([]);

        const targetKodeMks = id_mk ? [String(id_mk).trim()] : enrolledKodeMks;

        if (this._hasRawQuery()) {
          const clauses = ['v.kodemk IN (:kodeMks)'];
          const replacements = { kodeMks: targetKodeMks, limit: pagination.limit, offset: pagination.offset };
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
          return res.json(
            rows.map((r) => this._mapViewRowToDto(r, r.dosen_username, kelasByKodeMk.get(String(r.kodemk)) || ''))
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
          limit: pagination.limit,
          offset: pagination.offset,
        });
        return res.json(
          rows.map((r) => ({
            ...toBroadcastDto(r),
            kelas: kelasByKodeMk.get(String(r.kodemk)) || '',
          }))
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
      const broadcastId = req.params.id;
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
        return res.json(toBroadcastDto(row));
      }

      const activeKrs = await this._getActiveEnrolledKrsForMahasiswa(actor.id_user, req.query?.semester);
      const enrolledKodeMks = [...new Set(activeKrs.map((entry) => String(entry.kodemk)))];
      const kelasByKodeMk = new Map(activeKrs.map((entry) => [String(entry.kodemk), entry.kelas || '']));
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
        return res.json(this._mapViewRowToDto(r, r.dosen_username, kelasByKodeMk.get(String(r.kodemk)) || ''));
      }

      const row = await this.models.InfoBroadcast.findOne({
        where: { broadcastid: broadcastId, kodemk: { [Op.in]: enrolledKodeMks } },
        include: this._broadcastIncludes(),
      });
      if (!row) throw new AppError(404, 'Pesan broadcast tidak ditemukan.');
      return res.json({
        ...toBroadcastDto(row),
        kelas: kelasByKodeMk.get(String(row.kodemk)) || '',
      });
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

      const { id_mk, kode_mk, kategori = 'UMUM', judul, isi_pesan } = req.body || {};
      const cleanKodeMk = String(kode_mk || id_mk || '').trim();
      if (!cleanKodeMk) {
        throw new AppError(400, 'Mata kuliah wajib dipilih.');
      }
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

      const attachment = this._resolveAttachmentFromRequest(req);
      let dto;

      if (this._hasRawQuery()) {
        // Memanggil Stored Procedure sp_kirim_broadcast (memicu Trigger trg_validate_broadcast_pengampu)
        await this.models.sequelize.query(
          'CALL sp_kirim_broadcast(:nidn, :kodemk, :judul, :isi_pesan, :kategori)',
          {
            replacements: {
              nidn: dosen.nidn,
              kodemk: ownedCourse.kodemk,
              judul: validated.judul,
              isi_pesan: validated.isi_pesan,
              kategori: validated.kategori,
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
        dto = this._mapViewRowToDto(viewRows[0], dosen.username);
      } else {
        const created = await this.models.InfoBroadcast.create({
          nidn: dosen.nidn,
          kodemk: ownedCourse.kodemk,
          judul: validated.judul,
          isi_pesan: validated.isi_pesan,
          kategori: validated.kategori,
          attachment_uri: attachment.attachment_uri,
          attachment_name: attachment.attachment_name,
          updated_at: null,
        });

        dto = toBroadcastDto({
          ...created.get({ plain: true }),
          mataKuliah: ownedCourse.get ? ownedCourse.get({ plain: true }) : ownedCourse,
          dosen: dosen.get ? dosen.get({ plain: true }) : dosen,
        });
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

      const { id_mk, kode_mk, kategori = 'UMUM', judul, isi_pesan } = req.body || {};
      const nextKodeMk = kode_mk || id_mk ? String(kode_mk || id_mk).trim() : null;
      const validated = assertValidBroadcastPayload({ judul, isi_pesan, kategori });

      const dosen = await this.models.Dosen.findOne({ where: { username: actor.id_user } });
      if (!dosen) throw new AppError(404, 'Pesan broadcast tidak ditemukan.');

      const existing = await this.models.InfoBroadcast.findOne({
        where: { broadcastid: req.params.id, nidn: dosen.nidn },
      });
      if (!existing) throw new AppError(404, 'Pesan broadcast tidak ditemukan.');

      if (nextKodeMk && nextKodeMk !== String(existing.kodemk)) {
        const ownedCourse = await this.models.MataKuliah.findOne({
          where: { kodemk: nextKodeMk, nidn: dosen.nidn },
        });
        if (!ownedCourse) {
          throw new AppError(403, 'Anda tidak mengampu mata kuliah tersebut.');
        }
      }

      const attachment = this._resolveAttachmentFromRequest(
        req,
        existing.attachment_uri,
        existing.attachment_name
      );

      // Update memicu Trigger trg_mark_broadcast_edited & trg_validate_broadcast_pengampu di PostgreSQL
      await existing.update({
        ...(nextKodeMk ? { kodemk: nextKodeMk } : {}),
        kategori: validated.kategori,
        judul: validated.judul,
        isi_pesan: validated.isi_pesan,
        attachment_uri: attachment.attachment_uri,
        attachment_name: attachment.attachment_name,
      });

      const refreshed = await this.models.InfoBroadcast.findByPk(existing.broadcastid, {
        include: this._broadcastIncludes(),
      });
      const dto = toBroadcastDto(refreshed);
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

      const dosen = await this.models.Dosen.findOne({ where: { username: actor.id_user } });
      if (!dosen) throw new AppError(404, 'Pesan broadcast tidak ditemukan.');

      const deleted = await this.models.InfoBroadcast.destroy({
        where: { broadcastid: req.params.id, nidn: dosen.nidn },
      });
      if (!deleted) {
        throw new AppError(404, 'Pesan broadcast tidak ditemukan.');
      }
      this.realtimeHub?.publish('broadcast_deleted', { id_pengumuman: String(req.params.id) });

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
      // Status baca dikelola secara lokal di Room DB mahasiswa (skema 7 tabel tanpa detail_broadcast).
      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  }

  async toggleReaction(req, res, next) {
    try {
      if (req.user.role !== USER_ROLES.MAHASISWA) {
        throw new AppError(403, 'Hanya Mahasiswa yang dapat memberi reaksi pada pengumuman.');
      }
      return res.json({
        id_pengumuman: String(req.params.id),
        reaction: null,
        reactions_by_user: {},
      });
    } catch (err) {
      return next(err);
    }
  }
}

module.exports = BroadcastController;
