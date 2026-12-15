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

function parseSemesterRank(semesterText) {
  const clean = String(semesterText || '').trim();
  if (!clean) return { nums: [], term: -1, raw: '' };

  const nums = (clean.match(/\d+/g) || []).map((n) => Number(n));
  const low = clean.toLowerCase();
  let term = 0;
  if (low.includes('pendek') || low.includes('antara')) term = 3;
  else if (low.includes('genap')) term = 2;
  else if (low.includes('ganjil')) term = 1;

  return { nums, term, raw: low };
}

function compareSemesterAsc(a, b) {
  const pa = parseSemesterRank(a);
  const pb = parseSemesterRank(b);
  const maxLen = Math.max(pa.nums.length, pb.nums.length);
  for (let i = 0; i < maxLen; i++) {
    const na = pa.nums[i] ?? 0;
    const nb = pb.nums[i] ?? 0;
    if (na !== nb) return na - nb;
  }
  if (pa.term !== pb.term) return pa.term - pb.term;
  return pa.raw.localeCompare(pb.raw);
}

/**
 * Menyaring baris KRS Mahasiswa ke periode semester aktif/terbaru sesuai Kamus Data SRS
 * (`krs.semester` = "Periode semester aktif") tanpa menghapus riwayat broadcast lama.
 */
function resolveActiveSemesterKrsRows(krsRows = [], explicitSemester = null) {
  if (!Array.isArray(krsRows) || krsRows.length === 0) return [];

  const withSemester = krsRows.filter((row) => String(row?.semester || '').trim() !== '');
  if (withSemester.length === 0) return krsRows;

  const requested = String(explicitSemester || '').trim();
  if (requested) {
    const reqLower = requested.toLowerCase();
    return withSemester.filter((row) => String(row.semester).trim().toLowerCase() === reqLower);
  }

  let latestSemester = String(withSemester[0].semester).trim();
  for (const row of withSemester) {
    const candidate = String(row.semester).trim();
    if (compareSemesterAsc(candidate, latestSemester) > 0) {
      latestSemester = candidate;
    }
  }

  const targetLower = latestSemester.toLowerCase();
  return withSemester.filter((row) => String(row.semester).trim().toLowerCase() === targetLower);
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
  resolveActiveSemesterKrsRows,
};
