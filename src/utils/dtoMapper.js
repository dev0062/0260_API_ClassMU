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
    is_active: plain.is_active === undefined ? true : Boolean(plain.is_active),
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
 * Memetakan baris `krs` (+ relasi `mataKuliah` & `mahasiswaUser`) ke JSON KrsDto.
 */
function toKrsDto(krsRow) {
  const plain = typeof krsRow.get === 'function' ? krsRow.get({ plain: true }) : krsRow;
  const mk = plain.mataKuliah || {};
  const mhs = plain.mahasiswaUser?.mahasiswaProfile || {};
  return {
    id_krs: String(plain.krsid),
    id_mahasiswa: String(plain.userid),
    nim: mhs.nim || plain.mahasiswaUser?.username || '',
    nama_mahasiswa: mhs.namamhs || '',
    id_mk: String(plain.mkid),
    kode_mk: mk.kodemk || '',
    nama_mk: mk.namamk || '',
    kelas: mk.kelas || '',
    semester: plain.semester || '',
  };
}

/**
 * Memetakan baris `infobroadcast` (+ relasi `dosen`, `mataKuliah`, `details`) ke JSON BroadcastDto.
 */
function toBroadcastDto(broadcastRow, currentUserId = null) {
  const plain = typeof broadcastRow.get === 'function' ? broadcastRow.get({ plain: true }) : broadcastRow;
  const dosenUserId = plain.dosen?.userid ?? plain.id_dosen ?? '';
  const namaDosen = plain.dosen?.namadosen || plain.nama_dosen || '';
  const mk = plain.mataKuliah || {};
  const details = Array.isArray(plain.details) ? plain.details : [];

  const reactionsByUser = {};
  let myDetail = null;
  for (const item of details) {
    if (item.reaction) {
      reactionsByUser[String(item.userid)] = item.reaction;
    }
    if (currentUserId && String(item.userid) === String(currentUserId)) {
      myDetail = item;
    }
  }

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
    attachment_uri: plain.attachment_uri || null,
    attachment_name: plain.attachment_name || null,
    is_read: myDetail ? Boolean(myDetail.is_read) : false,
    read_at: myDetail?.read_at || null,
    reactions_by_user: reactionsByUser,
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
