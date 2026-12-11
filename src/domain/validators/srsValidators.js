const AppError = require('../errors/AppError');
const {
  ALLOWED_ROLES,
  ALLOWED_CATEGORIES,
  MAX_BROADCAST_TITLE_LENGTH,
  MAX_BROADCAST_BODY_LENGTH,
  MIN_PASSWORD_LENGTH,
} = require('../constants/srsRules');

const DEFAULT_PAGE_LIMIT = 20;
const MAX_PAGE_LIMIT = 20;

function isValidEmail(email) {
  if (!email || typeof email !== 'string') return false;
  const trimmed = email.trim();
  const atIndex = trimmed.indexOf('@');
  if (atIndex <= 0) return false;
  const domain = trimmed.slice(atIndex + 1);
  return domain.includes('.') && !domain.startsWith('.') && !domain.endsWith('.');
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
  assertValidBroadcastPayload,
  normalizePagination,
};
