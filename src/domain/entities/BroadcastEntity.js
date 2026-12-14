/**
 * Pemetaan entitas InfoPengumuman + status baca DetailBroadcast sesuai Kamus Data SRS.
 */
function toBroadcastEntity(row) {
  return {
    id_pengumuman: String(row.id_pengumuman),
    id_mk: String(row.id_mk),
    kode_mk: row.kode_mk || '',
    nama_mk: row.nama_mk || '',
    kelas: row.kelas || '',
    id_dosen: String(row.id_dosen),
    nama_dosen: row.nama_dosen || '',
    judul: row.judul,
    isi_pesan: row.isi_pesan,
    kategori: row.kategori,
    created_at: row.created_at,
    updated_at: row.updated_at || null,
    ...(typeof row.is_read === 'boolean' ? { is_read: row.is_read } : {}),
    ...(row.read_at !== undefined ? { read_at: row.read_at || null } : {}),
  };
}

module.exports = { toBroadcastEntity };
