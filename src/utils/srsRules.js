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
const MIN_PASSWORD_LENGTH = 6;
const DEFAULT_PRODI = '';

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
};
