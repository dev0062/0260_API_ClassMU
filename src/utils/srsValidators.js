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
const MAX_PASSWORD_LENGTH = 72;
const MAX_EMAIL_LENGTH = 50;
const MAX_ATTACHMENT_URI_LENGTH = 500;
const MAX_DATA_URI_LENGTH = 3 * 1024 * 1024;
const SQL_EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const ADMIN_UMY_EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@(mail\.)?umy\.ac\.id$/i;
const DOSEN_UMY_EMAIL_REGEX = /^[A-Za-z0-9._%+-]+@mail\.umy\.ac\.id$/i;
const MHS_UMY_EMAIL_REGEX = /^[A-Za-z0-9._%+-]+\.[A-Za-z]+\d{2}@mail\.umy\.ac\.id$/i;
const SEMESTER_REGEX = /^([1-9]|1[0-4])$/;
const STRONG_PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)\S{8,72}$/;
const MAX_FULL_NAME_LENGTH = 50;
const FULL_NAME_REGEX = /^\p{L}[\p{L} .,'’-]{1,49}$/u;
const REPEATED_NAME_PUNCT_REGEX = /(\.\.|,,|--|''|’’|[.,'’-]{3,})/;
const MULTI_SPACE_REGEX = / {2,}/;
const INVISIBLE_CHAR_REGEX = /[\u200B-\u200D\uFEFF\u00AD]/g;
const DIGITS_ONLY_REGEX = /^\d+$/;
const ALL_ZEROS_REGEX = /^0+$/;
const POSITIVE_INT_REGEX = /^[1-9]\d*$/;
const EXPECTED_ID_LENGTH_BY_ROLE = Object.freeze({
  [USER_ROLES.ADMIN]: { label: 'NIK Admin', length: 16 },
  [USER_ROLES.DOSEN]: { label: 'NIDN', length: 10 },
  [USER_ROLES.MAHASISWA]: { label: 'NIM', length: 11 },
});

function hasValidEmailLocalPart(cleanEmail) {
  const atIndex = cleanEmail.indexOf('@');
  if (atIndex <= 0) return false;
  const local = cleanEmail.slice(0, atIndex);
  if (local.startsWith('.') || local.endsWith('.') || local.includes('..')) {
    return false;
  }
  return true;
}

function isValidFullName(name) {
  if (!name || typeof name !== 'string') return false;
  const clean = name.trim();
  if (clean.length < 2 || clean.length > MAX_FULL_NAME_LENGTH) return false;
  if (/\d/.test(clean) || /[\r\n\t]/.test(clean)) return false;
  if (!FULL_NAME_REGEX.test(clean)) return false;
  if (REPEATED_NAME_PUNCT_REGEX.test(clean) || MULTI_SPACE_REGEX.test(clean)) return false;
  const letterMatches = clean.match(/\p{L}/gu);
  return Array.isArray(letterMatches) && letterMatches.length >= 2;
}

function isValidNomorInduk(role, nomorInduk) {
  if (!nomorInduk || typeof nomorInduk !== 'string') return false;
  const clean = nomorInduk.trim();
  if (!DIGITS_ONLY_REGEX.test(clean) || ALL_ZEROS_REGEX.test(clean)) return false;
  const rule = EXPECTED_ID_LENGTH_BY_ROLE[role];
  if (!rule) return true;
  return clean.length === rule.length;
}

function isStrongPassword(password) {
  if (!password || typeof password !== 'string') return false;
  const clean = password.trim();
  if (clean.length < MIN_PASSWORD_LENGTH || clean.length > MAX_PASSWORD_LENGTH) return false;
  return STRONG_PASSWORD_REGEX.test(clean);
}

function isValidEmail(email) {
  if (!email || typeof email !== 'string') return false;
  const clean = email.trim();
  if (clean.length > MAX_EMAIL_LENGTH) return false;
  return SQL_EMAIL_REGEX.test(clean) && hasValidEmailLocalPart(clean);
}

function isValidAnyUmyEmail(email) {
  if (!email || typeof email !== 'string') return false;
  const clean = email.trim();
  if (clean.length > MAX_EMAIL_LENGTH) return false;
  return ADMIN_UMY_EMAIL_REGEX.test(clean) && hasValidEmailLocalPart(clean);
}

function isValidUmyEmailForRole(role, email) {
  if (!email || typeof email !== 'string') return false;
  const clean = email.trim();
  if (clean.length > MAX_EMAIL_LENGTH || !hasValidEmailLocalPart(clean)) return false;
  if (role === USER_ROLES.ADMIN) return ADMIN_UMY_EMAIL_REGEX.test(clean);
  if (role === USER_ROLES.DOSEN) return DOSEN_UMY_EMAIL_REGEX.test(clean);
  if (role === USER_ROLES.MAHASISWA) return MHS_UMY_EMAIL_REGEX.test(clean);
  return isValidEmail(clean);
}

function assertValidRole(role) {
  if (!ALLOWED_ROLES.includes(role)) {
    throw new AppError(400, 'Role pengguna tidak valid.');
  }
}

function assertValidPassword(password, label = 'Kata sandi') {
  if (!password || typeof password !== 'string') {
    throw new AppError(
      400,
      `${label} minimal ${MIN_PASSWORD_LENGTH} karakter dan wajib mengandung huruf besar, huruf kecil, serta angka.`
    );
  }
  const clean = password.trim();
  if (/\s/.test(clean)) {
    throw new AppError(400, `${label} tidak boleh mengandung spasi.`);
  }
  if (clean.length > MAX_PASSWORD_LENGTH) {
    throw new AppError(400, `${label} maksimal ${MAX_PASSWORD_LENGTH} karakter.`);
  }
  if (!STRONG_PASSWORD_REGEX.test(clean)) {
    throw new AppError(
      400,
      `${label} minimal ${MIN_PASSWORD_LENGTH} karakter dan wajib mengandung huruf besar, huruf kecil, serta angka.`
    );
  }
  return clean;
}

/**
 * Validasi panjang kolom dan aturan email UMY sesuai PostgreSQL ClassMU:
 * - admin: nik maks 16, namaadmin maks 50, email maks 50 (@umy.ac.id / @mail.umy.ac.id)
 * - dosen: nidn maks 10, namadosen maks 50, email maks 50 (@mail.umy.ac.id)
 * - mahasiswa: nim maks 11, namamhs maks 50, email maks 50 (nama.prodi24@mail.umy.ac.id)
 */
function assertUserFieldConstraints(role, { nomor_induk, nama_lengkap, email }) {
  const idStr = String(nomor_induk || '').trim();
  const nameStr = String(nama_lengkap || '').trim();
  const emailStr = String(email || '').trim().toLowerCase();

  if (!idStr || !nameStr || !emailStr) {
    throw new AppError(400, 'Nomor induk, nama lengkap, dan email wajib diisi.');
  }
  if (emailStr.length > MAX_EMAIL_LENGTH) {
    throw new AppError(400, `Email maksimal ${MAX_EMAIL_LENGTH} karakter.`);
  }
  if (!isValidEmail(emailStr)) {
    throw new AppError(400, 'Format email tidak valid.');
  }
  if (nameStr.length > MAX_FULL_NAME_LENGTH) {
    throw new AppError(400, `Nama lengkap maksimal ${MAX_FULL_NAME_LENGTH} karakter.`);
  }
  if (!isValidFullName(nameStr)) {
    throw new AppError(
      400,
      "Nama lengkap hanya boleh berisi huruf, spasi tunggal, dan tanda baca nama (.,'-), tanpa angka."
    );
  }

  const idRule = EXPECTED_ID_LENGTH_BY_ROLE[role] || EXPECTED_ID_LENGTH_BY_ROLE[USER_ROLES.MAHASISWA];
  if (!DIGITS_ONLY_REGEX.test(idStr)) {
    throw new AppError(400, `${idRule.label} hanya boleh berisi angka.`);
  }
  if (idStr.length !== idRule.length) {
    throw new AppError(400, `${idRule.label} harus terdiri dari ${idRule.length} digit angka.`);
  }
  if (ALL_ZEROS_REGEX.test(idStr)) {
    throw new AppError(400, `${idRule.label} tidak boleh seluruhnya angka nol.`);
  }

  if (role === USER_ROLES.ADMIN) {
    if (!ADMIN_UMY_EMAIL_REGEX.test(emailStr)) {
      throw new AppError(400, 'Email Admin harus menggunakan domain @umy.ac.id atau @mail.umy.ac.id.');
    }
  } else if (role === USER_ROLES.DOSEN) {
    if (!DOSEN_UMY_EMAIL_REGEX.test(emailStr)) {
      throw new AppError(400, 'Email Dosen harus menggunakan domain @mail.umy.ac.id.');
    }
  } else {
    if (!MHS_UMY_EMAIL_REGEX.test(emailStr)) {
      throw new AppError(400, 'Email Mahasiswa harus berformat UMY (contoh: nama.ft24@mail.umy.ac.id).');
    }
  }

  return {
    nomorInduk: idStr,
    namaLengkap: nameStr,
    email: emailStr,
  };
}

function assertValidSemester(semester) {
  const clean = String(semester || '').trim();
  if (!SEMESTER_REGEX.test(clean)) {
    throw new AppError(400, 'Semester harus berupa angka 1 sampai 14.');
  }
  return clean;
}

function assertPositiveIntId(rawId, label = 'ID') {
  const clean = String(rawId ?? '').trim();
  if (!POSITIVE_INT_REGEX.test(clean)) {
    throw new AppError(400, `${label} tidak valid.`);
  }
  return Number(clean);
}

function assertSafeAttachmentUri(uri) {
  if (uri === null || uri === undefined || uri === '') return null;
  const clean = String(uri).trim();
  if (!clean) return null;
  if (clean.startsWith('/api/uploads/')) {
    if (clean.length > MAX_ATTACHMENT_URI_LENGTH || clean.includes('..')) {
      throw new AppError(400, 'URI lampiran tidak valid.');
    }
    return clean;
  }
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/i.test(clean)) {
    if (clean.length > MAX_DATA_URI_LENGTH) {
      throw new AppError(400, 'Ukuran lampiran gambar melebihi batas maksimal 2 MB.');
    }
    return clean;
  }
  if (/^https?:\/\/[^\s<>"']+$/i.test(clean) && clean.length <= MAX_ATTACHMENT_URI_LENGTH) {
    return clean;
  }
  throw new AppError(400, 'URI lampiran gambar tidak valid atau skema URL tidak diizinkan.');
}

function sanitizeBroadcastText(raw) {
  return String(raw ?? '')
    .replace(INVISIBLE_CHAR_REGEX, '')
    .trim();
}

function assertValidBroadcastPayload({ judul, isi_pesan, kategori = 'UMUM' }) {
  const cleanTitle = sanitizeBroadcastText(judul).replace(/[\r\n]+/g, ' ');
  const cleanBody = sanitizeBroadcastText(isi_pesan);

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
  MAX_PASSWORD_LENGTH,
  MAX_EMAIL_LENGTH,
  isValidEmail,
  isValidAnyUmyEmail,
  isValidUmyEmailForRole,
  isValidFullName,
  isValidNomorInduk,
  isStrongPassword,
  assertValidRole,
  assertValidPassword,
  assertUserFieldConstraints,
  assertValidSemester,
  assertPositiveIntId,
  assertSafeAttachmentUri,
  assertValidBroadcastPayload,
  normalizePagination,
};
