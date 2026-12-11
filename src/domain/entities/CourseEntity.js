/**
 * Pemetaan entitas MataKuliah sesuai Kamus Data SRS.
 */
function toCourseEntity(row) {
  return {
    id_mk: String(row.id_mk),
    kode_mk: row.kode_mk,
    nama_mk: row.nama_mk,
    kelas: row.kelas,
    jadwal: row.jadwal,
    ruang: row.ruang,
    id_dosen: String(row.id_dosen),
    nama_dosen: row.nama_dosen || '',
    ...(row.semester ? { semester: row.semester } : {}),
  };
}

module.exports = { toCourseEntity };
