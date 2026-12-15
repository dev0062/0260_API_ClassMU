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

  const nomorInduk = profile.nidn || profile.nim || plain.username || '';
  const namaLengkap = profile.namaadmin || profile.namadosen || profile.namamhs || plain.username || '';

  return {
    id_user: String(plain.userid),
    nomor_induk: String(nomorInduk),
    nama_lengkap: String(namaLengkap),
    email: profile.email || '',
    role,
    prodi: '',
    is_active: true,
    created_at: '',
    updated_at: '',
  };
}

/**
 * Memetakan baris `matakuliah` (+ dosenUser/dosenProfile & semester KRS) ke JSON CourseDto.
 */
function toCourseDto(courseRow, semester = '') {
  const plain = typeof courseRow.get === 'function' ? courseRow.get({ plain: true }) : courseRow;
  const namaDosen =
    plain.dosenUser?.dosenProfile?.namadosen ||
    plain.dosen?.namadosen ||
    plain.nama_dosen ||
    '';

  return {
    id_mk: String(plain.mkid),
    kode_mk: plain.kodemk || '',
    nama_mk: plain.namamk || '',
    kelas: plain.kelas || '',
    id_dosen: String(plain.userid),
    nama_dosen: namaDosen,
    jadwal: '',
    ruang: '',
    semester: semester || '',
  };
}

/**
 * Memetakan baris `infobroadcast` (+ relasi `dosen` & `mataKuliah`) ke JSON BroadcastDto.
 */
function toBroadcastDto(broadcastRow) {
  const plain = typeof broadcastRow.get === 'function' ? broadcastRow.get({ plain: true }) : broadcastRow;
  const dosenUserId = plain.dosen?.userid ?? plain.id_dosen ?? '';
  const namaDosen = plain.dosen?.namadosen || plain.nama_dosen || '';
  const mk = plain.mataKuliah || {};

  return {
    id_pengumuman: String(plain.broadcastid),
    id_mk: String(plain.mkid),
    kode_mk: mk.kodemk || plain.kode_mk || '',
    nama_mk: mk.namamk || plain.nama_mk || '',
    kelas: mk.kelas || plain.kelas || '',
    id_dosen: String(dosenUserId),
    nama_dosen: namaDosen,
    judul: plain.judul,
    isi_pesan: plain.isi_pesan,
    kategori: plain.kategori,
    created_at: plain.created_at,
    updated_at: plain.updated_at || null,
  };
}

module.exports = {
  toApiRole,
  toDbStatus,
  toUserDto,
  toCourseDto,
  toBroadcastDto,
};
