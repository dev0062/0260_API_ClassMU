const { USER_ROLES } = require('./srsRules');

const STATUS_TO_ROLE = Object.freeze({
  admin: USER_ROLES.ADMIN,
  dosen: USER_ROLES.DOSEN,
  mhs: USER_ROLES.MAHASISWA,
});

const ROLE_TO_STATUS = Object.freeze({
  [USER_ROLES.ADMIN]: 'admin',
  [USER_ROLES.DOSEN]: 'dosen',
  [USER_ROLES.MAHASISWA]: 'mhs',
});

function toApiRole(dbStatus) {
  return STATUS_TO_ROLE[String(dbStatus || '').toLowerCase()] || 'MAHASISWA';
}

function toDbStatus(apiRole) {
  return ROLE_TO_STATUS[String(apiRole || '').toUpperCase()] || null;
}

/**
 * Memetakan gabungan baris `users` + (`admin` / `dosen` / `mahasiswa`) ke JSON UserDto.
 */
function toUserDto(userRow) {
  const plain = typeof userRow.get === 'function' ? userRow.get({ plain: true }) : userRow;
  const role = toApiRole(plain.status);
  const profile =
    plain.adminProfile ||
    plain.dosenProfile ||
    plain.mahasiswaProfile ||
    {};

  const nomorInduk = profile.nik || profile.nidn || profile.nim || plain.username || '';
  const namaLengkap = profile.namaadmin || profile.namadosen || profile.namamhs || plain.username || '';

  return {
    id_user: String(plain.username),
    nomor_induk: String(nomorInduk),
    nama_lengkap: String(namaLengkap),
    email: profile.email || '',
    role,
    prodi: '',
    is_active: plain.is_active === undefined ? true : Boolean(plain.is_active),
    created_at: '',
    updated_at: '',
  };
}

/**
 * Memetakan baris `matakuliah` (+ relasi `dosen` & `kelas` KRS) ke JSON CourseDto.
 */
function toCourseDto(courseRow, kelas = '') {
  const plain = typeof courseRow.get === 'function' ? courseRow.get({ plain: true }) : courseRow;
  const namaDosen =
    plain.dosen?.namadosen ||
    plain.dosenUser?.dosenProfile?.namadosen ||
    plain.nama_dosen ||
    '';

  return {
    id_mk: String(plain.kodemk),
    kode_mk: plain.kodemk || '',
    nama_mk: plain.namamk || '',
    kelas: kelas || plain.kelas || '',
    id_dosen: String(plain.dosen?.username || plain.nidn || ''),
    nama_dosen: namaDosen,
    jadwal: '',
    ruang: '',
    semester: plain.semester || '',
  };
}

/**
 * Memetakan baris `krs` (+ relasi `mataKuliah` & `mahasiswa`) ke JSON KrsDto.
 */
function toKrsDto(krsRow) {
  const plain = typeof krsRow.get === 'function' ? krsRow.get({ plain: true }) : krsRow;
  const mk = plain.mataKuliah || {};
  const mhs = plain.mahasiswa || {};
  return {
    id_krs: String(plain.krsid),
    id_mahasiswa: String(mhs.username || plain.nim || ''),
    nim: plain.nim || mhs.nim || '',
    nama_mahasiswa: mhs.namamhs || '',
    id_mk: String(plain.kodemk),
    kode_mk: mk.kodemk || plain.kodemk || '',
    nama_mk: mk.namamk || '',
    kelas: plain.kelas || '',
    semester: mk.semester || '',
  };
}

/**
 * Memetakan baris `infobroadcast` (+ relasi `dosen`, `mataKuliah`) ke JSON BroadcastDto.
 */
function toBroadcastDto(broadcastRow, reactionsByUser = {}) {
  const plain = typeof broadcastRow.get === 'function' ? broadcastRow.get({ plain: true }) : broadcastRow;
  const dosenUserId = plain.dosen?.username ?? plain.nidn ?? '';
  const namaDosen = plain.dosen?.namadosen || plain.nama_dosen || '';
  const mk = plain.mataKuliah || {};

  return {
    id_pengumuman: String(plain.broadcastid),
    id_mk: String(plain.kodemk),
    kode_mk: mk.kodemk || plain.kodemk || '',
    nama_mk: mk.namamk || plain.nama_mk || '',
    kelas: plain.kelas || mk.kelas || 'ALL',
    id_dosen: String(dosenUserId),
    nama_dosen: namaDosen,
    judul: plain.judul,
    isi_pesan: plain.isi_pesan,
    kategori: plain.kategori,
    created_at: plain.created_at,
    updated_at: plain.updated_at || null,
    attachment_uri: plain.attachment_uri || null,
    attachment_name: plain.attachment_name || null,
    is_read: false,
    read_at: null,
    reactions_by_user: reactionsByUser || {},
  };
}

module.exports = {
  toApiRole,
  toDbStatus,
  toUserDto,
  toCourseDto,
  toKrsDto,
  toBroadcastDto,
};
