const AppError = require('./AppError');
const {
  USER_ROLES,
  ALLOWED_ROLES,
  ALLOWED_CATEGORIES,
  MAX_BROADCAST_TITLE_LENGTH,
  MAX_BROADCAST_BODY_LENGTH,
  MIN_PASSWORD_LENGTH,
} = require('./srsRules');

const DEFAULT_PAGE_LIMIT = 20;
const MAX_PAGE_LIMIT = 20;
const SQL_EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

function isValidEmail(email) {
  if (!email || typeof email !== 'string') return false;
  return SQL_EMAIL_REGEX.test(email.trim());
}

function assertValidRole(role) {
  if (!ALLOWED_ROLES.includes(role)) {
    throw new AppError(400, 'Role pengguna tidak valid.');
  }
}

function assertValidPassword(password, label = 'Kata sandi') {
  if (!password || String(password).trim().length < MIN_PASSWORD_LENGTH) {
    throw new AppError(400, `${label} minimal ${MIN_PASSWORD_LENGTH} karakter.`);
  }
}

/**
 * Validasi panjang kolom sesuai definisi tabel PostgreSQL:
 * - users.username: maks 50
 * - admin: namaadmin maks 100, email maks 100
 * - dosen: nidn maks 20, namadosen maks 50, email maks 50
 * - mahasiswa: nim maks 20, namamhs maks 50, email maks 50
 */
function assertUserFieldConstraints(role, { nomor_induk, nama_lengkap, email }) {
  const idStr = String(nomor_induk || '').trim();
  const nameStr = String(nama_lengkap || '').trim();
  const emailStr = String(email || '').trim().toLowerCase();

  if (!idStr || !nameStr || !emailStr) {
    throw new AppError(400, 'Nomor induk, nama lengkap, dan email wajib diisi.');
  }
  if (!isValidEmail(emailStr)) {
    throw new AppError(400, 'Format email tidak valid.');
  }

  if (role === USER_ROLES.ADMIN) {
    if (idStr.length > 50) throw new AppError(400, 'Username Admin maksimal 50 karakter.');
    if (nameStr.length > 100) throw new AppError(400, 'Nama Admin maksimal 100 karakter.');
    if (emailStr.length > 100) throw new AppError(400, 'Email Admin maksimal 100 karakter.');
  } else {
    const idLabel = role === USER_ROLES.DOSEN ? 'NIDN' : 'NIM';
    if (idStr.length > 20) throw new AppError(400, `${idLabel} maksimal 20 karakter.`);
    if (nameStr.length > 50) throw new AppError(400, 'Nama lengkap maksimal 50 karakter.');
    if (emailStr.length > 50) throw new AppError(400, 'Email maksimal 50 karakter.');
  }

  return {
    nomorInduk: idStr,
    namaLengkap: nameStr,
    email: emailStr,
  };
}

function assertValidBroadcastPayload({ judul, isi_pesan, kategori = 'UMUM' }) {
  const cleanTitle = judul ? String(judul).trim() : '';
  const cleanBody = isi_pesan ? String(isi_pesan).trim() : '';

  if (!cleanTitle || !cleanBody) {
    throw new AppError(400, 'Judul dan isi pesan wajib diisi.');
  }
  if (cleanTitle.length > MAX_BROADCAST_TITLE_LENGTH) {
    throw new AppError(400, `Judul maksimal ${MAX_BROADCAST_TITLE_LENGTH} karakter.`);
  }
  if (cleanBody.length > MAX_BROADCAST_BODY_LENGTH) {
    throw new AppError(400, `Isi pesan maksimal ${MAX_BROADCAST_BODY_LENGTH} karakter.`);
  }
  if (!ALLOWED_CATEGORIES.includes(kategori)) {
    throw new AppError(400, 'Kategori tidak valid.');
  }

  return { judul: cleanTitle, isi_pesan: cleanBody, kategori };
}

/**
 * Normalisasi pagination sesuai SRS 5.1 (maksimal 20 pesan per halaman).
 */
function normalizePagination({ page = 1, limit = DEFAULT_PAGE_LIMIT } = {}) {
  const parsedPage = Math.max(1, Number.parseInt(page, 10) || 1);
  const parsedLimit = Number.parseInt(limit, 10) || DEFAULT_PAGE_LIMIT;
  const safeLimit = Math.min(MAX_PAGE_LIMIT, Math.max(1, parsedLimit));
  const offset = (parsedPage - 1) * safeLimit;
  return { page: parsedPage, limit: safeLimit, offset };
}

module.exports = {
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
  isValidEmail,
  assertValidRole,
  assertValidPassword,
  assertUserFieldConstraints,
  assertValidBroadcastPayload,
  normalizePagination,
};
