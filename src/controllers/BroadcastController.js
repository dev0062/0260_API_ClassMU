const { Op } = require('sequelize');
const AppError = require('../utils/AppError');
const {
  USER_ROLES,
  ALLOWED_CATEGORIES,
  ALLOWED_REACTIONS,
  resolveActiveSemesterKrsRows,
} = require('../utils/srsRules');
const { assertValidBroadcastPayload, normalizePagination } = require('../utils/srsValidators');
const { toBroadcastDto } = require('../utils/dtoMapper');

/**
 * Controller Pengumuman Broadcast (Model: InfoBroadcast, DetailBroadcast, Dosen, MataKuliah, Krs).
 * Mendukung upload lampiran gambar <= 2 MB (Multer), status baca, & reaksi emoji 1-pilihan (SRS v0.2).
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
    this.listReactions = this.listReactions.bind(this);
    this.removeReaction = this.removeReaction.bind(this);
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
    const { MataKuliah, Dosen, DetailBroadcast } = this.models;
    const includes = [
      { model: MataKuliah, as: 'mataKuliah', attributes: ['mkid', 'kodemk', 'namamk', 'kelas'], required: true },
      { model: Dosen, as: 'dosen', attributes: ['dosenid', 'userid', 'namadosen'], required: true },
    ];
    if (DetailBroadcast) {
      includes.push({
        model: DetailBroadcast,
        as: 'details',
        attributes: ['userid', 'is_read', 'read_at', 'reaction'],
        required: false,
      });
    }
    return includes;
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

  async _findBroadcastForMahasiswa(broadcastId, mahasiswaUserId, requestedSemester = null) {
    const krsRows = await this.models.Krs.findAll({
      where: { userid: mahasiswaUserId },
      attributes: ['mkid', 'semester'],
    });
    const activeRows = resolveActiveSemesterKrsRows(
      krsRows,
      requestedSemester || process.env.ACTIVE_SEMESTER
    );
    const enrolledMkIds = activeRows.map((entry) => entry.mkid);
    if (enrolledMkIds.length === 0) return null;

    return this.models.InfoBroadcast.findOne({
      where: { broadcastid: broadcastId, mkid: { [Op.in]: enrolledMkIds } },
      include: this._broadcastIncludes(),
    });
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
        return res.json(rows.map((r) => toBroadcastDto(r, actor.id_user)));
      }

      if (actor.role === USER_ROLES.MAHASISWA) {
        const krsRows = await this.models.Krs.findAll({
          where: { userid: actor.id_user },
          attributes: ['mkid', 'semester'],
        });
        const activeRows = resolveActiveSemesterKrsRows(
          krsRows,
          req.query?.semester || process.env.ACTIVE_SEMESTER
        );
        const enrolledMkIds = activeRows.map((entry) => entry.mkid);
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
        return res.json(rows.map((r) => toBroadcastDto(r, actor.id_user)));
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
        return res.json(toBroadcastDto(row, actor.id_user));
      }

      const row = await this._findBroadcastForMahasiswa(
        broadcastId,
        actor.id_user,
        req.query?.semester
      );
      if (!row) throw new AppError(404, 'Pesan broadcast tidak ditemukan.');
      return res.json(toBroadcastDto(row, actor.id_user));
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

      const attachment = this._resolveAttachmentFromRequest(req);
      const created = await this.models.InfoBroadcast.create({
        dosenid: dosen.dosenid,
        mkid: ownedCourse.mkid,
        judul: validated.judul,
        isi_pesan: validated.isi_pesan,
        kategori: validated.kategori,
        attachment_uri: attachment.attachment_uri,
        attachment_name: attachment.attachment_name,
        updated_at: null,
      });

      const dto = toBroadcastDto({
        ...created.get({ plain: true }),
        mataKuliah: ownedCourse.get({ plain: true }),
        dosen: dosen.get({ plain: true }),
        details: [],
      });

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

      const attachment = this._resolveAttachmentFromRequest(
        req,
        existing.attachment_uri,
        existing.attachment_name
      );
      const timestampValue = this.models.sequelize?.literal
        ? this.models.sequelize.literal('CURRENT_TIMESTAMP')
        : new Date();

      await existing.update({
        ...(id_mk ? { mkid: id_mk } : {}),
        kategori: validated.kategori,
        judul: validated.judul,
        isi_pesan: validated.isi_pesan,
        attachment_uri: attachment.attachment_uri,
        attachment_name: attachment.attachment_name,
        updated_at: timestampValue,
      });

      const refreshed = await this.models.InfoBroadcast.findByPk(existing.broadcastid, {
        include: this._broadcastIncludes(),
      });
      const dto = toBroadcastDto(refreshed, actor.id_user);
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

      const dosen = await this.models.Dosen.findOne({ where: { userid: actor.id_user } });
      if (!dosen) throw new AppError(404, 'Pesan broadcast tidak ditemukan.');

      const deleted = await this.models.InfoBroadcast.destroy({
        where: { broadcastid: req.params.id, dosenid: dosen.dosenid },
      });
      if (!deleted) throw new AppError(404, 'Pesan broadcast tidak ditemukan.');
      this.realtimeHub?.publish('broadcast_deleted', { id_pengumuman: String(req.params.id) });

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
      const broadcast = await this._findBroadcastForMahasiswa(req.params.id, req.user.id_user);
      if (!broadcast) {
        throw new AppError(404, 'Pesan broadcast tidak ditemukan.');
      }

      if (this.models.DetailBroadcast) {
        const existing = await this.models.DetailBroadcast.findOne({
          where: { broadcastid: broadcast.broadcastid, userid: req.user.id_user },
        });
        const now = this.models.sequelize?.literal
          ? this.models.sequelize.literal('CURRENT_TIMESTAMP')
          : new Date();
        if (existing) {
          await existing.update({ is_read: true, read_at: existing.read_at || now });
        } else {
          await this.models.DetailBroadcast.create({
            broadcastid: broadcast.broadcastid,
            userid: req.user.id_user,
            is_read: true,
            read_at: now,
          });
        }
      }
      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  }

  async toggleReaction(req, res, next) {
    try {
      if (req.user.role !== USER_ROLES.MAHASISWA) {
        throw new AppError(403, 'Hanya Mahasiswa yang dapat memberikan reaksi emoji.');
      }
      const emoji = String(req.body?.emoji || req.body?.reaction || '').trim();
      if (!ALLOWED_REACTIONS.includes(emoji)) {
        throw new AppError(400, 'Reaksi emoji tidak valid.');
      }

      const broadcast = await this._findBroadcastForMahasiswa(req.params.id, req.user.id_user);
      if (!broadcast) {
        throw new AppError(404, 'Pesan broadcast tidak ditemukan.');
      }

      const existing = await this.models.DetailBroadcast.findOne({
        where: { broadcastid: broadcast.broadcastid, userid: req.user.id_user },
      });
      const nextReaction = existing?.reaction === emoji ? null : emoji;
      const now = this.models.sequelize?.literal
        ? this.models.sequelize.literal('CURRENT_TIMESTAMP')
        : new Date();

      if (existing) {
        await existing.update({
          is_read: true,
          read_at: existing.read_at || now,
          reaction: nextReaction,
        });
      } else {
        await this.models.DetailBroadcast.create({
          broadcastid: broadcast.broadcastid,
          userid: req.user.id_user,
          is_read: true,
          read_at: now,
          reaction: nextReaction,
        });
      }

      const allDetails = await this.models.DetailBroadcast.findAll({
        where: { broadcastid: broadcast.broadcastid },
        attributes: ['userid', 'reaction'],
      });
      const reactionsByUser = {};
      for (const row of allDetails) {
        if (row.reaction) reactionsByUser[String(row.userid)] = row.reaction;
      }

      this.realtimeHub?.publish('broadcast_reaction', {
        id_pengumuman: String(broadcast.broadcastid),
      });

      return res.json({
        id_pengumuman: String(broadcast.broadcastid),
        reaction: nextReaction,
        reactions_by_user: reactionsByUser,
      });
    } catch (err) {
      return next(err);
    }
  }

  async listReactions(req, res, next) {
    try {
      const actor = req.user;
      if (actor.role !== USER_ROLES.DOSEN && actor.role !== USER_ROLES.MAHASISWA) {
        throw new AppError(403, 'Admin tidak memiliki akses ke reaksi broadcast.');
      }
      const rows = await this.models.DetailBroadcast.findAll({
        where: {
          broadcastid: req.params.id,
          reaction: { [Op.ne]: null },
        },
        attributes: ['userid', 'reaction'],
      });
      const counts = {};
      const reactionsByUser = {};
      for (const row of rows) {
        reactionsByUser[String(row.userid)] = row.reaction;
        counts[row.reaction] = (counts[row.reaction] || 0) + 1;
      }
      return res.json({
        id_pengumuman: String(req.params.id),
        total: rows.length,
        counts,
        reactions_by_user: reactionsByUser,
      });
    } catch (err) {
      return next(err);
    }
  }

  async removeReaction(req, res, next) {
    try {
      if (req.user.role !== USER_ROLES.MAHASISWA) {
        throw new AppError(403, 'Hanya Mahasiswa yang dapat menghapus reaksi emoji.');
      }
      await this.models.DetailBroadcast.update(
        { reaction: null },
        { where: { broadcastid: req.params.id, userid: req.user.id_user } }
      );
      this.realtimeHub?.publish('broadcast_reaction', {
        id_pengumuman: String(req.params.id),
      });
      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  }
}

module.exports = BroadcastController;
