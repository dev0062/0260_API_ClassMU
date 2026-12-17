/**
 * Penyimpanan in-memory (RAM) reaksi emoji 1-pilihan per mahasiswa per broadcast.
 * Dipakai bersama RealtimeHub (SSE) agar reaksi tampil real-time di Dosen & Mahasiswa
 * tanpa menambah tabel baru di PostgreSQL (menjaga skema tetap 7 tabel).
 */
class ReactionStore {
  constructor() {
    /** @type {Map<string, Map<string, string>>} broadcastId -> (username -> emoji) */
    this.store = new Map();
  }

  getMap(broadcastId) {
    const entry = this.store.get(String(broadcastId));
    if (!entry) return {};
    return Object.fromEntries(entry.entries());
  }

  toggle(broadcastId, username, emoji) {
    const key = String(broadcastId);
    const userKey = String(username);
    if (!this.store.has(key)) {
      this.store.set(key, new Map());
    }
    const perUser = this.store.get(key);
    const prev = perUser.get(userKey);
    let nextReaction = emoji;
    if (prev === emoji) {
      perUser.delete(userKey);
      nextReaction = null;
    } else {
      perUser.set(userKey, emoji);
    }
    return {
      reaction: nextReaction,
      reactionsByUser: this.getMap(key),
    };
  }

  pruneUsers(broadcastId, allowedUsernamesSet) {
    const entry = this.store.get(String(broadcastId));
    if (!entry || !(allowedUsernamesSet instanceof Set)) return;
    for (const username of entry.keys()) {
      if (!allowedUsernamesSet.has(username)) {
        entry.delete(username);
      }
    }
    if (entry.size === 0) {
      this.store.delete(String(broadcastId));
    }
  }

  clearBroadcast(broadcastId) {
    this.store.delete(String(broadcastId));
  }
}

module.exports = ReactionStore;
