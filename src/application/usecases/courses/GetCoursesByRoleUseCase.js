const AppError = require('../../../domain/errors/AppError');
const { USER_ROLES } = require('../../../domain/constants/srsRules');

/**
 * Use Case Daftar Mata Kuliah sesuai Role:
 * - DOSEN (REQ-DSN-1): mata kuliah yang diampu
 * - MAHASISWA (REQ-MHS-1): mata kuliah yang diambil pada KRS
 */
class GetCoursesByRoleUseCase {
  constructor({ courseRepository }) {
    this.courseRepository = courseRepository;
  }

  async execute(actor) {
    if (!actor) {
      throw new AppError(401, 'Pengguna belum terautentikasi.');
    }
    if (actor.role === USER_ROLES.DOSEN) {
      return this.courseRepository.findByDosen(actor.id_user);
    }
    if (actor.role === USER_ROLES.MAHASISWA) {
      return this.courseRepository.findByMahasiswaKrs(actor.id_user);
    }
    throw new AppError(403, 'Role ini tidak memiliki akses ke daftar mata kuliah.');
  }
}

module.exports = GetCoursesByRoleUseCase;
