/**
 * Pemetaan entitas User publik (menghapus password_hash sebelum dikirim ke client).
 */
function toPublicUser(row) {
  return {
    id_user: String(row.id_user),
    nomor_induk: row.nomor_induk,
    nama_lengkap: row.nama_lengkap,
    email: row.email,
    role: row.role,
    prodi: row.prodi,
    is_active: row.is_active,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

module.exports = { toPublicUser };
