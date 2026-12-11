const AppError = require('../../../domain/errors/AppError');
const {
  USER_ROLES,
  ALLOWED_CATEGORIES,
  MAX_BROADCAST_TITLE_LENGTH,
  MAX_BROADCAST_BODY_LENGTH,
} = require('../../../domain/constants/srsRules');

/**
 * Use Case Pengumuman Broadcast (REQ-DSN-1..5 & REQ-MHS-1..5).
 */
class ManageBroadcastsUseCase {
  constructor({ broadcastRepository, courseRepository }) {
    this.broadcastRepository = broadcastRepository;
    this.courseRepository = courseRepository;
  }

  async listByRole(actor) {
    if (actor.role === USER_ROLES.DOSEN) {
      return this.broadcastRepository.findByDosen(actor.id_user);
    }
    if (actor.role === USER_ROLES.MAHASISWA) {
      return this.broadcastRepository.findByMahasiswaKrs(actor.id_user);
    }
    throw new AppError(403, 'Admin tidak memiliki akses ke modul broadcast perkuliahan.');
  }

  async create(actor, { id_mk, kategori = 'UMUM', judul, isi_pesan } = {}) {
    if (actor.role !== USER_ROLES.DOSEN) {
      throw new AppError(403, 'Hanya Dosen yang dapat mengirim pesan broadcast.');
    }

    const cleanTitle = judul ? String(judul).trim() : '';
    const cleanBody = isi_pesan ? String(isi_pesan).trim() : '';

    if (!id_mk || !cleanTitle || !cleanBody) {
      throw new AppError(400, 'Mata kuliah, judul, dan isi pesan wajib diisi.');
    }
    if (cleanTitle.length > MAX_BROADCAST_TITLE_LENGTH || cleanBody.length > MAX_BROADCAST_BODY_LENGTH) {
      throw new AppError(
        400,
        `Judul maksimal ${MAX_BROADCAST_TITLE_LENGTH} karakter dan isi maksimal ${MAX_BROADCAST_BODY_LENGTH} karakter.`
      );
    }
    if (!ALLOWED_CATEGORIES.includes(kategori)) {
      throw new AppError(400, 'Kategori tidak valid.');
    }

    const ownedCourse = await this.courseRepository.findOwnedByDosen(id_mk, actor.id_user);
    if (!ownedCourse) {
      throw new AppError(403, 'Anda tidak mengampu mata kuliah tersebut.');
    }

    return this.broadcastRepository.create({
      id_mk,
      id_dosen: actor.id_user,
      judul: cleanTitle,
      isi_pesan: cleanBody,
      kategori,
      courseMeta: ownedCourse,
    });
  }

  async update(actor, broadcastId, { id_mk, kategori = 'UMUM', judul, isi_pesan } = {}) {
    if (actor.role !== USER_ROLES.DOSEN) {
      throw new AppError(403, 'Hanya Dosen yang dapat mengedit pesan broadcast.');
    }

    const cleanTitle = judul ? String(judul).trim() : '';
    const cleanBody = isi_pesan ? String(isi_pesan).trim() : '';

    if (
      !cleanTitle ||
      !cleanBody ||
      cleanTitle.length > MAX_BROADCAST_TITLE_LENGTH ||
      cleanBody.length > MAX_BROADCAST_BODY_LENGTH
    ) {
      throw new AppError(
        400,
        `Judul (maks ${MAX_BROADCAST_TITLE_LENGTH}) dan isi pesan (maks ${MAX_BROADCAST_BODY_LENGTH}) harus valid.`
      );
    }
    if (!ALLOWED_CATEGORIES.includes(kategori)) {
      throw new AppError(400, 'Kategori tidak valid.');
    }

    const updated = await this.broadcastRepository.updateByOwner(broadcastId, actor.id_user, {
      id_mk: id_mk || null,
      kategori,
      judul: cleanTitle,
      isi_pesan: cleanBody,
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
