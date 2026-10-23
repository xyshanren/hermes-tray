//! Session DAO — implementation (T-Q-S1.2).
//!
//! Provides CRUD over the `sessions` table plus FTS5 search across
//! `messages_fts`. All write paths update `updated_at` to the current
//! monotonic unix-ms timestamp so list ordering stays stable.

use rusqlite::{params, OptionalExtension, Row};
use uuid::Uuid;

use crate::db::dao::{SearchHit, Session, SessionDAO, SessionPatch};
use crate::db::pool::DbPool;
use crate::db::{DbError, DbResult};

/// Session DAO — borrows the pool for the lifetime of the call.
pub struct SessionDao<'a> {
    pool: &'a DbPool,
}

impl<'a> SessionDao<'a> {
    pub fn new(pool: &'a DbPool) -> Self {
        Self { pool }
    }

    /// Generate a new uuid v4 string for session.id.
    fn new_id() -> String {
        Uuid::new_v4().to_string()
    }

    /// Monotonic-ish unix milliseconds timestamp for ordering + freshness.
    fn unix_ms_now() -> i64 {
        use std::time::{SystemTime, UNIX_EPOCH};
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map(|d| d.as_millis() as i64)
            .unwrap_or(0)
    }

    /// Map a `sessions` row into a [`Session`] struct.
    /// Column order MUST match the SELECT below.
    fn row_to_session(row: &Row<'_>) -> rusqlite::Result<Session> {
        Ok(Session {
            id: row.get(0)?,
            title: row.get(1)?,
            persona_id: row.get(2)?,
            project_dir: row.get(3)?,
            project_context: row.get(4)?,
            created_at: row.get(5)?,
            updated_at: row.get(6)?,
            last_msg_at: row.get(7)?,
            msg_count: row.get(8)?,
            total_tokens: row.get(9)?,
            model: row.get(10)?,
            metadata: row.get(11)?,
        })
    }

    /// Shared SELECT column list for the sessions table.
    /// Used by list / get / create / update so the column order stays in lockstep.
    const SELECT_COLUMNS: &'static str =
        "id, title, persona_id, project_dir, project_context, created_at, updated_at, \
         last_msg_at, msg_count, total_tokens, model, metadata";
}

impl<'a> SessionDAO for SessionDao<'a> {
    fn list(&self, limit: i64, offset: i64) -> DbResult<Vec<Session>> {
        let conn = self.pool.get()?;
        let sql = format!(
            "SELECT {} FROM sessions \
             ORDER BY COALESCE(last_msg_at, created_at) DESC, created_at DESC \
             LIMIT ?1 OFFSET ?2",
            Self::SELECT_COLUMNS
        );
        let mut stmt = conn.prepare(&sql)?;
        let rows = stmt
            .query_map(params![limit, offset], Self::row_to_session)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    }

    fn get(&self, id: &str) -> DbResult<Session> {
        let conn = self.pool.get()?;
        let sql = format!(
            "SELECT {} FROM sessions WHERE id = ?1",
            Self::SELECT_COLUMNS
        );
        let session = conn
            .query_row(&sql, params![id], Self::row_to_session)
            .optional()?;
        session.ok_or_else(|| DbError::NotFound(format!("session id={id}")))
    }

    fn create(
        &self,
        title: &str,
        persona_id: Option<&str>,
        project_dir: Option<&str>,
        project_context: Option<&str>,
        // v0.2-alpha-23 (manual Tauri verification) — record the
        // model the user picked so the stats modal can group usage
        // by model instead of showing "unknown". Without this,
        // sessions.model is always NULL → COALESCE fallback in the
        // stats SQL → user sees "unknown" in the by-model table.
        model: Option<&str>,
    ) -> DbResult<Session> {
        let conn = self.pool.get()?;
        let id = Self::new_id();
        let now = Self::unix_ms_now();
        conn.execute(
            "INSERT INTO sessions \
             (id, title, persona_id, project_dir, project_context, model, created_at, updated_at) \
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
            params![
                id,
                title,
                persona_id,
                project_dir,
                project_context,
                model,
                now
            ],
        )?;
        self.get(&id)
    }

    fn update(&self, id: &str, patch: SessionPatch) -> DbResult<Session> {
        let conn = self.pool.get()?;

        // Build dynamic SET clause + positional params in matching order.
        //   field is None           -> not mentioned in patch (no change)
        //   field is Some(Some(x))  -> SET field = x
        //   field is Some(None)     -> SET field = NULL (explicit clear)
        let mut sets: Vec<String> = Vec::new();
        let mut bind_values: Vec<Box<dyn rusqlite::ToSql>> = Vec::new();

        if let Some(v) = &patch.title {
            sets.push(format!("title = ?{}", bind_values.len() + 1));
            bind_values.push(Box::new(v.clone()));
        }
        if let Some(v) = &patch.persona_id {
            sets.push(format!("persona_id = ?{}", bind_values.len() + 1));
            match v {
                Some(s) => bind_values.push(Box::new(s.clone())),
                None => bind_values.push(Box::new(rusqlite::types::Null)),
            }
        }
        if let Some(v) = &patch.project_dir {
            sets.push(format!("project_dir = ?{}", bind_values.len() + 1));
            match v {
                Some(s) => bind_values.push(Box::new(s.clone())),
                None => bind_values.push(Box::new(rusqlite::types::Null)),
            }
        }
        if let Some(v) = &patch.project_context {
            sets.push(format!("project_context = ?{}", bind_values.len() + 1));
            match v {
                Some(s) => bind_values.push(Box::new(s.clone())),
                None => bind_values.push(Box::new(rusqlite::types::Null)),
            }
        }
        if let Some(v) = &patch.model {
            sets.push(format!("model = ?{}", bind_values.len() + 1));
            match v {
                Some(s) => bind_values.push(Box::new(s.clone())),
                None => bind_values.push(Box::new(rusqlite::types::Null)),
            }
        }
        if let Some(v) = &patch.metadata {
            sets.push(format!("metadata = ?{}", bind_values.len() + 1));
            bind_values.push(Box::new(v.clone()));
        }

        let now = Self::unix_ms_now();

        if sets.is_empty() {
            // Empty patch — just bump updated_at so callers can use this as a "touch".
            let changed = conn.execute(
                "UPDATE sessions SET updated_at = ?1 WHERE id = ?2",
                params![now, id],
            )?;
            if changed == 0 {
                return Err(DbError::NotFound(format!("session id={id}")));
            }
        } else {
            // Append updated_at + id placeholders, preserving binding order.
            let updated_at_idx = bind_values.len() + 1;
            let id_idx = bind_values.len() + 2;
            sets.push(format!("updated_at = ?{updated_at_idx}"));
            let sql = format!(
                "UPDATE sessions SET {} WHERE id = ?{id_idx}",
                sets.join(", ")
            );
            bind_values.push(Box::new(now));
            bind_values.push(Box::new(id.to_string()));

            let mut stmt = conn.prepare(&sql)?;
            let params_iter: Vec<&dyn rusqlite::ToSql> = bind_values
                .iter()
                .map(|b| b.as_ref() as &dyn rusqlite::ToSql)
                .collect();
            let changed = stmt.execute(params_iter.as_slice())?;
            if changed == 0 {
                return Err(DbError::NotFound(format!("session id={id}")));
            }
        }

        self.get(id)
    }

    fn delete(&self, id: &str) -> DbResult<()> {
        let conn = self.pool.get()?;
        // ON DELETE CASCADE on messages.session_id + session_tags.session_id
        // handles the dependent rows. Trigger messages_ad auto-syncs FTS.
        let changed = conn.execute("DELETE FROM sessions WHERE id = ?1", params![id])?;
        if changed == 0 {
            return Err(DbError::NotFound(format!("session id={id}")));
        }
        Ok(())
    }

    fn clear_all(&self) -> DbResult<usize> {
        let conn = self.pool.get()?;
        // alpha-14: wipe every session row. The schema's ON DELETE
        // CASCADE handles messages + session_tags; the messages_ad
        // trigger re-syncs the FTS5 index. We don't VACUUM here — the
        // user's app stays snappy even at 10k+ rows of dead tuples;
        // SQLite's auto-vacuum will reclaim space on the next close.
        let changed = conn.execute("DELETE FROM sessions", [])?;
        Ok(changed)
    }

    fn search(&self, query: &str, limit: i64) -> DbResult<Vec<SearchHit>> {
        // v0.4.1 — CJK queries can't go through FTS5: the schema's
        // `tokenize='porter unicode61'` treats a run of contiguous CJK
        // characters as ONE token (it doesn't segment Chinese), so a
        // substring like "音频" inside "…请解释下 音频频谱 …" never
        // matches. Route any query containing CJK to a LIKE fallback
        // over `messages.content` (full scan is fine at personal-session
        // scale); Latin queries keep the BM25-ranked FTS path.
        if query.chars().any(is_cjk) {
            self.search_like(query, limit)
        } else {
            self.search_fts(query, limit)
        }
    }

    fn touch(&self, id: &str) -> DbResult<()> {
        let conn = self.pool.get()?;
        let now = Self::unix_ms_now();
        let changed = conn.execute(
            "UPDATE sessions SET last_msg_at = ?1, updated_at = ?1 WHERE id = ?2",
            params![now, id],
        )?;
        if changed == 0 {
            return Err(DbError::NotFound(format!("session id={id}")));
        }
        Ok(())
    }
}

// ── v0.4.1 — CJK search helpers (used by SessionDao::search) ───────────

impl<'a> SessionDao<'a> {
    /// FTS5 path — unchanged behavior (BM25 rank + snippet() highlights).
    fn search_fts(&self, query: &str, limit: i64) -> DbResult<Vec<SearchHit>> {
        let conn = self.pool.get()?;
        // FTS5: match against messages_fts, JOIN back to messages + sessions for full info.
        // snippet() returns content with <b>...</b> highlights around matched terms.
        // ORDER BY rank uses BM25 (smaller = better).
        let mut stmt = conn.prepare(
            "SELECT m.id, m.session_id, s.title, \
                    snippet(messages_fts, 0, '<b>', '</b>', '...', 32) AS snippet, \
                    rank \
             FROM messages_fts f \
             JOIN messages m ON f.rowid = m.rowid \
             JOIN sessions s ON m.session_id = s.id \
             WHERE messages_fts MATCH ?1 \
             ORDER BY rank \
             LIMIT ?2",
        )?;
        let hits = stmt
            .query_map(params![query, limit], |row| {
                Ok(SearchHit {
                    message_id: row.get(0)?,
                    session_id: row.get(1)?,
                    session_title: row.get(2)?,
                    snippet: row.get(3)?,
                    rank: row.get(4)?,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(hits)
    }

    /// CJK fallback — substring `LIKE` over messages, ordered by recency.
    ///
    /// Builds the snippet in Rust (FTS5's snippet() only works on fts
    /// tables): first match, a ~64-char window, wrapped in the same
    /// `<b>...</b>` the frontend already renders. `rank` reuses
    /// `messages.rowid` as a recency proxy — the frontend orders by the
    /// SQL ORDER BY, never by rank itself.
    fn search_like(&self, query: &str, limit: i64) -> DbResult<Vec<SearchHit>> {
        let conn = self.pool.get()?;
        // Escape LIKE wildcards so a query like "100%" matches literally.
        let escaped = query
            .replace('\\', "\\\\")
            .replace('%', "\\%")
            .replace('_', "\\_");
        let pattern = format!("%{escaped}%");
        let mut stmt = conn.prepare(
            "SELECT m.id, m.session_id, s.title, m.content, m.rowid \
             FROM messages m \
             JOIN sessions s ON m.session_id = s.id \
             WHERE m.content LIKE ?1 ESCAPE '\\' \
             ORDER BY m.rowid DESC \
             LIMIT ?2",
        )?;
        let rows = stmt
            .query_map(params![pattern, limit], |row| {
                let content: String = row.get(3)?;
                Ok(SearchHit {
                    message_id: row.get(0)?,
                    session_id: row.get(1)?,
                    session_title: row.get(2)?,
                    snippet: build_like_snippet(&content, query),
                    // Recency proxy: newer rows get a smaller (better) rank.
                    rank: row.get::<_, i64>(4)? as f64,
                })
            })?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(rows)
    }
}

/// True if `ch` is a CJK ideograph / kana / hangul codepoint. Deliberately
/// broad: any CJK-bearing query is better served by substring matching
/// than by unicode61's whole-run tokenization.
fn is_cjk(ch: char) -> bool {
    matches!(ch as u32,
        0x4E00..=0x9FFF    // CJK Unified Ideographs
        | 0x3400..=0x4DBF  // CJK Extension A
        | 0x20000..=0x2A6DF // Extension B
        | 0x3040..=0x30FF  // Hiragana + Katakana
        | 0xAC00..=0xD7AF  // Hangul syllables
        | 0x3000..=0x303F  // CJK punctuation (，。etc. — query side only)
    )
}

/// Build an FTS-style snippet for a LIKE search hit: first occurrence of
/// `query` wrapped in `<b>...</b>` inside a ~64-char window with leading /
/// trailing `...` — matching the shape of FTS5's
/// `snippet(t, '<b>', '</b>', '...', 32)` output the frontend renders.
fn build_like_snippet(content: &str, query: &str) -> String {
    const WINDOW: usize = 64;
    let start = content.find(query).unwrap_or(0);
    let match_end = start + query.len();
    let window_start = content
        .char_indices()
        .map(|(i, _)| i)
        .filter(|&i| i <= start)
        .rev()
        .find(|&i| start - i >= WINDOW / 2 || i == 0)
        .unwrap_or(0);
    let window_end = content
        .char_indices()
        .map(|(i, _)| i)
        .find(|&i| i >= match_end + WINDOW / 2)
        .unwrap_or(content.len());
    let window_end = content[window_end..]
        .char_indices()
        .next()
        .map(|(rel, _)| window_end + rel)
        .unwrap_or(content.len());
    let lead = if window_start > 0 { "..." } else { "" };
    let tail = if window_end < content.len() {
        "..."
    } else {
        ""
    };
    format!(
        "{lead}{}<b>{}</b>{}{tail}",
        &content[window_start..start],
        &content[start..match_end],
        &content[match_end..window_end],
    )
}

// ── alpha-14: clear_all DAO tests ──────────────────────────────────────
//
// Verifies that `DELETE FROM sessions` cascades to `messages` and
// `session_tags` via the schema's ON DELETE CASCADE constraints, and
// that the FTS5 index re-syncs via the `messages_ad` trigger.

#[cfg(test)]
mod tests {
    use crate::db::dao::{MessageDAO, SessionDAO};
    use crate::db::pool::{open_pool, Db};

    fn fresh_db() -> Db {
        let dir = std::env::temp_dir().join(format!("hermes_test_{}", uuid::Uuid::new_v4()));
        std::fs::create_dir_all(&dir).unwrap();
        let pool = open_pool(&dir.join("test.db")).unwrap();
        Db::new(pool)
    }

    #[test]
    fn clear_all_removes_every_session() {
        let db = fresh_db();
        // Seed 3 sessions.
        for title in ["alpha", "beta", "gamma"] {
            db.session().create(title, None, None, None, None).unwrap();
        }
        assert_eq!(db.session().list(10, 0).unwrap().len(), 3);
        // Clear all.
        let removed = db.session().clear_all().unwrap();
        assert_eq!(removed, 3);
        assert_eq!(db.session().list(10, 0).unwrap().len(), 0);
    }

    #[test]
    fn clear_all_cascades_to_messages() {
        let db = fresh_db();
        let s1 = db
            .session()
            .create("with-messages", None, None, None, None)
            .unwrap();
        // Append 2 messages to s1.
        db.message().append(&s1.id, "user", "hi", None).unwrap();
        db.message()
            .append(&s1.id, "assistant", "hello", None)
            .unwrap();
        // Add a 2nd session with no messages.
        db.session()
            .create("empty", None, None, None, None)
            .unwrap();
        // Clear all — messages from s1 should cascade-delete.
        let removed = db.session().clear_all().unwrap();
        assert_eq!(removed, 2);
        // list_by_session for the deleted session should error or
        // return empty (cascade deleted the parent row).
        let messages = db.message().list_by_session(&s1.id, 100, 0).unwrap();
        assert_eq!(messages.len(), 0);
    }

    #[test]
    fn clear_all_on_empty_table_returns_zero() {
        let db = fresh_db();
        let removed = db.session().clear_all().unwrap();
        assert_eq!(removed, 0);
    }

    // ── v0.4.1 — CJK search (LIKE fallback) tests ──────────────────────

    fn seed_cjk_session(db: &Db) -> String {
        let s = db
            .session()
            .create("你有视频相关的技能吗", None, None, None, None)
            .unwrap();
        db.message()
            .append(&s.id, "user", "请解释下 音频频谱 是什么？", None)
            .unwrap();
        db.message()
            .append(
                &s.id,
                "assistant",
                "常用工具：ascii-video 和 songsee，都支持视频。",
                None,
            )
            .unwrap();
        s.id
    }

    #[test]
    fn cjk_substring_query_hits_via_like_fallback() {
        let db = fresh_db();
        seed_cjk_session(&db);
        // "音频" is a substring of the token "音频频谱" — impossible
        // under unicode61 tokenization; must hit through the LIKE path.
        let hits = db.session().search("音频", 10).unwrap();
        assert_eq!(hits.len(), 1);
        assert!(hits[0].snippet.contains("<b>音频</b>"));
        // "视频" appears mid-sentence inside a long CJK run.
        let hits = db.session().search("视频", 10).unwrap();
        assert!(hits.iter().any(|h| h.snippet.contains("<b>视频</b>")));
    }

    #[test]
    fn cjk_search_snippet_shape_matches_fts_output() {
        let db = fresh_db();
        seed_cjk_session(&db);
        let hits = db.session().search("音频", 10).unwrap();
        let snip = &hits[0].snippet;
        // Content is shorter than the 64-char window → no lead/tail ellipsis.
        // The match is inside the token "音频频谱" — exactly the case FTS missed.
        assert_eq!(snip, "请解释下 <b>音频</b>频谱 是什么？");
    }

    #[test]
    fn latin_query_still_uses_fts_path() {
        let db = fresh_db();
        seed_cjk_session(&db);
        // songsee is a latin token — goes through FTS5 as before.
        let hits = db.session().search("songsee", 10).unwrap();
        assert_eq!(hits.len(), 1);
        assert!(hits[0].snippet.contains("<b>songsee</b>"));
    }

    #[test]
    fn like_wildcards_in_query_match_literally() {
        let db = fresh_db();
        let s = db.session().create("pct", None, None, None, None).unwrap();
        db.message()
            .append(&s.id, "user", "进度 100% 完成_了", None)
            .unwrap();
        // % and _ are LIKE metacharacters — must match literally, not
        // act as wildcards. Queries contain CJK so they take the LIKE path.
        let hits = db.session().search("度 100%", 10).unwrap();
        assert_eq!(hits.len(), 1);
        assert!(hits[0].snippet.contains("<b>度 100%</b>"));
        let hits = db.session().search("完成_了", 10).unwrap();
        assert_eq!(hits.len(), 1);
    }
}
