const AppError = require('../../../domain/errors/AppError');
const { USER_ROLES, ALLOWED_CATEGORIES } = require('../../../domain/constants/srsRules');
const {
  assertValidBroadcastPayload,
  normalizePagination,
} = require('../../../domain/validators/srsValidators');

/**
 * Use Case Pengumuman Broadcast (REQ-DSN-1..5 & REQ-MHS-1..5).
 */
class ManageBroadcastsUseCase {
  constructor({ broadcastRepository, courseRepository, notificationService = null }) {
    this.broadcastRepository = broadcastRepository;
    this.courseRepository = courseRepository;
    this.notificationService = notificationService;
  }

  async listByRole(actor, query = {}) {
    const { search = '', id_mk = null, kategori = null, page, limit } = query;
    if (kategori && !ALLOWED_CATEGORIES.includes(kategori)) {
      throw new AppError(400, 'Filter kategori tidak valid.');
    }
    const pagination = normalizePagination({ page, limit });
    const options = {
      search,
      id_mk,
      kategori,
      limit: pagination.limit,
      offset: pagination.offset,
    };

    if (actor.role === USER_ROLES.DOSEN) {
      return this.broadcastRepository.findByDosen(actor.id_user, options);
    }
    if (actor.role === USER_ROLES.MAHASISWA) {
      return this.broadcastRepository.findByMahasiswaKrs(actor.id_user, options);
    }
    throw new AppError(403, 'Admin tidak memiliki akses ke modul broadcast perkuliahan.');
  }

  async getDetail(actor, broadcastId) {
    if (actor.role !== USER_ROLES.DOSEN && actor.role !== USER_ROLES.MAHASISWA) {
      throw new AppError(403, 'Admin tidak memiliki akses ke detail broadcast perkuliahan.');
    }
    const detail = await this.broadcastRepository.findByIdForRole(broadcastId, actor);
    if (!detail) {
      throw new AppError(404, 'Pesan broadcast tidak ditemukan.');
    }
    return detail;
  }

  async create(actor, { id_mk, kategori = 'UMUM', judul, isi_pesan } = {}) {
    if (actor.role !== USER_ROLES.DOSEN) {
      throw new AppError(403, 'Hanya Dosen yang dapat mengirim pesan broadcast.');
    }
    if (!id_mk) {
      throw new AppError(400, 'Mata kuliah wajib dipilih.');
    }

    const validated = assertValidBroadcastPayload({ judul, isi_pesan, kategori });

    const ownedCourse = await this.courseRepository.findOwnedByDosen(id_mk, actor.id_user);
    if (!ownedCourse) {
      throw new AppError(403, 'Anda tidak mengampu mata kuliah tersebut.');
    }

    const created = await this.broadcastRepository.create({
      id_mk,
      id_dosen: actor.id_user,
      judul: validated.judul,
      isi_pesan: validated.isi_pesan,
      kategori: validated.kategori,
      courseMeta: ownedCourse,
    });

    // REQ-DSN-4: Kirim push notification otomatis ke mahasiswa mata kuliah tujuan
    if (this.notificationService) {
      await this.notificationService.sendCourseBroadcastNotification(created);
    }

    return created;
  }

  async update(actor, broadcastId, { id_mk, kategori = 'UMUM', judul, isi_pesan } = {}) {
    if (actor.role !== USER_ROLES.DOSEN) {
      throw new AppError(403, 'Hanya Dosen yang dapat mengedit pesan broadcast.');
    }

    const validated = assertValidBroadcastPayload({ judul, isi_pesan, kategori });

    const updated = await this.broadcastRepository.updateByOwner(broadcastId, actor.id_user, {
      id_mk: id_mk || null,
      kategori: validated.kategori,
      judul: validated.judul,
      isi_pesan: validated.isi_pesan,
    });
    if (!updated) {
      throw new AppError(404, 'Pesan broadcast tidak ditemukan.');
    }
    return updated;
  }

  async remove(actor, broadcastId) {
    if (actor.role !== USER_ROLES.DOSEN) {
      throw new AppError(403, 'Hanya Dosen yang dapat menghapus pesan broadcast.');
    }
    const deleted = await this.broadcastRepository.deleteByOwner(broadcastId, actor.id_user);
    if (!deleted) {
      throw new AppError(404, 'Pesan broadcast tidak ditemukan.');
    }
  }

  async markRead(actor, broadcastId) {
    if (actor.role !== USER_ROLES.MAHASISWA) {
      throw new AppError(403, 'Hanya Mahasiswa yang dapat mencatat status baca pengumuman.');
    }
    await this.broadcastRepository.markRead(broadcastId, actor.id_user);
  }
}

module.exports = ManageBroadcastsUseCase;
