const AppError = require('./AppError');

/**
 * Aturan bisnis dan batasan SRS Sistem Broadcast Message Info Perkuliahan (ClassMU).
 */
const USER_ROLES = Object.freeze({
  ADMIN: 'ADMIN',
  DOSEN: 'DOSEN',
  MAHASISWA: 'MAHASISWA',
});

const ALLOWED_ROLES = Object.freeze(Object.values(USER_ROLES));

const ALLOWED_CATEGORIES = Object.freeze(['JADWAL', 'TUGAS', 'RUANGAN', 'UMUM']);

const ALLOWED_REACTIONS = Object.freeze(['👍', '❤️', '😂', '😮', '😢', '🙏']);

const MAX_BROADCAST_TITLE_LENGTH = 100;
const MAX_BROADCAST_BODY_LENGTH = 1000;
const MAX_ATTACHMENT_SIZE_BYTES = 2 * 1024 * 1024;
const MIN_PASSWORD_LENGTH = 8;
const DEFAULT_PRODI = '';
const DEFAULT_ACADEMIC_YEAR = '2026/2027';
const DEFAULT_SEMESTER_TERM = 'GANJIL';

/**
 * Membaca periode semester aktif berjalan (SRS Kamus Data: "pada semester berjalan").
 * Konfigurasi ringan via env tanpa menambah tabel baru:
 * - ACTIVE_SEMESTER_TERM: 'GANJIL' (default), 'GENAP', atau 'ALL'
 * - ACTIVE_ACADEMIC_YEAR: '2026/2027' (default)
 */
function getActiveSemesterConfig() {
  const rawTerm = String(process.env.ACTIVE_SEMESTER_TERM || DEFAULT_SEMESTER_TERM)
    .trim()
    .toUpperCase();
  const term = ['GANJIL', 'GENAP', 'ALL'].includes(rawTerm) ? rawTerm : DEFAULT_SEMESTER_TERM;
  const academicYear = String(process.env.ACTIVE_ACADEMIC_YEAR || DEFAULT_ACADEMIC_YEAR).trim() || DEFAULT_ACADEMIC_YEAR;
  const termTitle = term === 'GANJIL' ? 'Ganjil' : term === 'GENAP' ? 'Genap' : 'Semua Periode';
  return {
    term,
    academicYear,
    label: term === 'ALL' ? `${academicYear} (Semua)` : `${academicYear} ${termTitle}`,
  };
}

/**
 * Memeriksa apakah angka/label semester mata kuliah cocok dengan periode semester aktif (Ganjil/Genap).
 * Semester 1, 3, 5, 7, ... = GANJIL; Semester 2, 4, 6, 8, ... = GENAP.
 */
function isSemesterInActiveTerm(semesterValue, activeTerm = getActiveSemesterConfig().term) {
  const normalizedTerm = String(activeTerm || DEFAULT_SEMESTER_TERM).trim().toUpperCase();
  if (normalizedTerm === 'ALL') return true;

  const clean = String(semesterValue ?? '').trim().toLowerCase();
  if (!clean) return true;
  if (clean.includes('ganjil')) return normalizedTerm === 'GANJIL';
  if (clean.includes('genap')) return normalizedTerm === 'GENAP';

  const match = clean.match(/\d+/);
  if (!match) return true;
  const num = Number(match[0]);
  if (!Number.isInteger(num) || num <= 0) return true;

  return normalizedTerm === 'GANJIL' ? num % 2 === 1 : num % 2 === 0;
}

function assertSemesterInActiveTerm(semesterValue, config = getActiveSemesterConfig()) {
  if (isSemesterInActiveTerm(semesterValue, config.term)) {
    return;
  }
  const clean = String(semesterValue ?? '').trim();
  const num = Number((clean.match(/\d+/) || [])[0]);
  const courseParity = Number.isInteger(num) && num > 0 ? (num % 2 === 1 ? 'Ganjil' : 'Genap') : clean;
  throw new AppError(
    400,
    `Mata kuliah Semester ${clean} (${courseParity}) tidak aktif pada periode berjalan (${config.label}).`
  );
}

/**
 * Menyaring baris KRS Mahasiswa berdasarkan periode semester berjalan (Ganjil/Genap),
 * sambil tetap mendukung MKWU / mengulang lintas semester dalam periode yang sama (misal Sem 1, 3, 5 pada Ganjil),
 * atau menyaring eksplisit jika `explicitSemester` diberikan (misal "5,1").
 */
function resolveActiveSemesterKrsRows(krsRows = [], explicitSemester = null) {
  if (!Array.isArray(krsRows) || krsRows.length === 0) return [];

  const requested = String(explicitSemester || '').trim();
  if (requested) {
    const requestedSet = new Set(
      requested
        .split(',')
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean)
    );
    if (requestedSet.size === 0) return krsRows;
    return krsRows.filter((row) => requestedSet.has(String(row?.semester || '').trim().toLowerCase()));
  }

  return krsRows.filter((row) => isSemesterInActiveTerm(row?.semester));
}

module.exports = {
  USER_ROLES,
  ALLOWED_ROLES,
  ALLOWED_CATEGORIES,
  ALLOWED_REACTIONS,
  MAX_BROADCAST_TITLE_LENGTH,
  MAX_BROADCAST_BODY_LENGTH,
  MAX_ATTACHMENT_SIZE_BYTES,
  MIN_PASSWORD_LENGTH,
  DEFAULT_PRODI,
  getActiveSemesterConfig,
  isSemesterInActiveTerm,
  assertSemesterInActiveTerm,
  resolveActiveSemesterKrsRows,
};
