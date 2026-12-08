use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::Read;
use std::path::Path;
use std::sync::Mutex;

use rusqlite::config::DbConfig;
use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use crate::error::BibleError;
use crate::models::{Book, SearchVerse, Translation, Verse};

pub const WORLD_TRANSLATION_ID_BASE: i64 = 1_000_000;
pub const MIN_WORLD_PACK_BYTES: u64 = 512;
pub const MAX_WORLD_PACK_BYTES: u64 = 100 * 1024 * 1024; // 100 MiB safety cap
pub const MAX_BOOKS_IN_PACK: usize = 120;
pub const MAX_VERSES_IN_PACK: usize = 50_000;
pub const MAX_TEXT_FIELD_BYTES: usize = 32_768;

const SQLITE_MAGIC_HEADER: &[u8; 16] = b"SQLite format 3\0";

pub const MANIFEST_CHECKSUM_KEYS: [&str; 15] = [
    "schema_version",
    "id",
    "abbreviation",
    "name",
    "language",
    "language_name",
    "countries",
    "coverage",
    "license_name",
    "license_text",
    "credit_text",
    "source_url",
    "release_date",
    "pack_version",
    "cleared",
];

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldPackManifest {
    pub schema_version: String,
    pub id: String,
    pub abbreviation: String,
    pub name: String,
    pub language: String,
    pub language_name: String,
    pub countries: Vec<String>,
    pub coverage: String,
    pub license_name: String,
    #[serde(default)]
    pub license_url: String,
    pub license_text: String,
    pub credit_text: String,
    pub source_url: String,
    pub release_date: String,
    pub pack_version: String,
    #[serde(default = "default_text_direction")]
    pub text_direction: String,
    pub cleared: bool,
    pub content_checksum: String,
    pub size_bytes: u64,
    pub file_sha256: String,
    pub book_count: usize,
    pub verse_count: usize,
}

fn default_text_direction() -> String {
    "ltr".to_string()
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldPackInspection {
    pub manifest: WorldPackManifest,
    pub sample_books: Vec<String>,
}

pub struct WorldPackDb {
    conn: Mutex<Connection>,
    pub manifest: WorldPackManifest,
    pub synthetic_id: i64,
}

impl std::fmt::Debug for WorldPackDb {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.debug_struct("WorldPackDb")
            .field("id", &self.manifest.id)
            .field("synthetic_id", &self.synthetic_id)
            .finish_non_exhaustive()
    }
}

/// Generate a deterministic non-colliding positive synthetic translation ID (`>= 1_000_000`)
/// from a pack identifier so World Mode IDs can never collide with `lifestone.db` IDs `1..=11`.
pub fn synthetic_translation_id(pack_id: &str) -> i64 {
    let mut hash: u32 = 2_166_136_261;
    for b in pack_id.as_bytes() {
        hash ^= u32::from(*b);
        hash = hash.wrapping_mul(16_777_619);
    }
    WORLD_TRANSLATION_ID_BASE + i64::from(hash & 0x0FFF_FFFF)
}

/// Validate a pack ID slug to block path traversal, special filenames, or unsafe characters.
pub fn validate_pack_id(raw: &str) -> Result<(), BibleError> {
    if raw.len() < 2 || raw.len() > 64 {
        return Err(BibleError::InvalidReference(
            "Pack ID must be 2-64 characters long.".into(),
        ));
    }
    let bytes = raw.as_bytes();
    if !bytes[0].is_ascii_lowercase() && !bytes[0].is_ascii_digit() {
        return Err(BibleError::InvalidReference(
            "Pack ID must start with a lowercase letter or digit.".into(),
        ));
    }
    if !bytes
        .iter()
        .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || *b == b'-' || *b == b'_')
    {
        return Err(BibleError::InvalidReference(
            "Pack ID may only contain lowercase letters, digits, '-' or '_'.".into(),
        ));
    }
    let upper = raw.to_ascii_uppercase();
    let stem = upper.split('.').next().unwrap_or("");
    if matches!(
        stem,
        "CON"
            | "PRN"
            | "AUX"
            | "NUL"
            | "COM1"
            | "COM2"
            | "COM3"
            | "COM4"
            | "COM5"
            | "COM6"
            | "COM7"
            | "COM8"
            | "COM9"
            | "LPT1"
            | "LPT2"
            | "LPT3"
            | "LPT4"
            | "LPT5"
            | "LPT6"
            | "LPT7"
            | "LPT8"
            | "LPT9"
    ) {
        return Err(BibleError::InvalidReference(
            "Pack ID uses a reserved system name.".into(),
        ));
    }
    Ok(())
}

/// Compute the SHA-256 hex digest and byte length of a file by streaming in 64 KiB chunks.
pub fn compute_file_sha256(path: &Path) -> Result<(String, u64), BibleError> {
    let meta = std::fs::symlink_metadata(path).map_err(|e| {
        BibleError::InvalidReference(format!("Cannot inspect pack file metadata: {e}"))
    })?;
    if !meta.file_type().is_file() {
        return Err(BibleError::InvalidReference(
            "Selected path is not a regular file.".into(),
        ));
    }
    let len = meta.len();
    if !(MIN_WORLD_PACK_BYTES..=MAX_WORLD_PACK_BYTES).contains(&len) {
        return Err(BibleError::InvalidReference(format!(
            "Pack file size ({len} bytes) is outside safe bounds ({MIN_WORLD_PACK_BYTES}..={MAX_WORLD_PACK_BYTES} bytes)."
        )));
    }

    let mut file = File::open(path).map_err(|e| {
        BibleError::InvalidReference(format!("Could not open pack file: {e}"))
    })?;

    let mut magic = [0u8; 16];
    file.read_exact(&mut magic).map_err(|_| {
        BibleError::InvalidReference("File is too short to be a valid SQLite Bible pack.".into())
    })?;
    if &magic != SQLITE_MAGIC_HEADER {
        return Err(BibleError::InvalidReference(
            "Invalid file header: file is not a SQLite 3 Bible pack.".into(),
        ));
    }

    let mut hasher = Sha256::new();
    hasher.update(magic);
    let mut total: u64 = 16;
    let mut buf = vec![0u8; 65_536].into_boxed_slice();
    loop {
        let n = file.read(&mut buf).map_err(|e| {
            BibleError::InvalidReference(format!("Failed reading pack file: {e}"))
        })?;
        if n == 0 {
            break;
        }
        total = total.saturating_add(n as u64);
        if total > MAX_WORLD_PACK_BYTES {
            return Err(BibleError::InvalidReference(
                "Pack file exceeded maximum safe size while reading.".into(),
            ));
        }
        hasher.update(&buf[..n]);
    }

    Ok((hex::encode(hasher.finalize()), total))
}

fn write_len_str(hasher: &mut Sha256, s: &str) {
    let bytes = s.as_bytes();
    let len = u32::try_from(bytes.len()).unwrap_or(u32::MAX);
    hasher.update(len.to_be_bytes());
    hasher.update(bytes);
}

fn ensure_safe_text(label: &str, value: &str, allow_newlines: bool) -> Result<(), BibleError> {
    if value.trim().is_empty() {
        return Err(BibleError::InvalidReference(format!(
            "Pack manifest field '{label}' is required and cannot be empty."
        )));
    }
    if value.len() > MAX_TEXT_FIELD_BYTES {
        return Err(BibleError::InvalidReference(format!(
            "Pack field '{label}' exceeds maximum allowed length."
        )));
    }
    if value.contains('\0') {
        return Err(BibleError::InvalidReference(format!(
            "Pack field '{label}' contains illegal null bytes."
        )));
    }
    if !allow_newlines
        && value
            .chars()
            .any(|c| c.is_control() && c != '\t')
    {
        return Err(BibleError::InvalidReference(format!(
            "Pack field '{label}' contains invalid control characters."
        )));
    }
    Ok(())
}

/// Apply `SQLite` hardening before reading any schema objects or data from an untrusted file.
fn open_hardened_readonly_sqlite(path: &Path) -> Result<Connection, BibleError> {
    // Deliberately omit SQLITE_OPEN_URI so filenames with '?' or '=' cannot activate VFS URI params.
    let flags = OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NO_MUTEX;
    let conn = Connection::open_with_flags(path, flags)?;
    conn.set_db_config(DbConfig::SQLITE_DBCONFIG_DEFENSIVE, true)?;
    conn.set_db_config(DbConfig::SQLITE_DBCONFIG_ENABLE_TRIGGER, false)?;
    conn.set_db_config(DbConfig::SQLITE_DBCONFIG_ENABLE_FTS3_TOKENIZER, false)?;
    conn.execute_batch(
        "PRAGMA query_only = ON; PRAGMA trusted_schema = OFF; PRAGMA writable_schema = OFF; PRAGMA busy_timeout = 3000;",
    )?;
    Ok(conn)
}

fn audit_sqlite_schema(conn: &Connection) -> Result<(), BibleError> {
    let mut stmt = conn.prepare("SELECT type, name FROM sqlite_master")?;
    let mut rows = stmt.query([])?;

    let mut tables = HashSet::new();
    while let Some(row) = rows.next()? {
        let obj_type: String = row.get(0)?;
        let obj_name: String = row.get(1)?;
        let lower_type = obj_type.to_ascii_lowercase();

        if lower_type == "trigger" || lower_type == "view" {
            return Err(BibleError::InvalidReference(format!(
                "Security check failed: untrusted pack contains disallowed SQL {lower_type} '{obj_name}'."
            )));
        }

        if lower_type == "table" {
            let allowed = matches!(
                obj_name.as_str(),
                "pack_manifest"
                    | "books"
                    | "verses"
                    | "verses_search"
                    | "verses_search_fts"
                    | "verses_search_fts_data"
                    | "verses_search_fts_idx"
                    | "verses_search_fts_docsize"
                    | "verses_search_fts_config"
            ) || obj_name.starts_with("sqlite_");

            if !allowed {
                return Err(BibleError::InvalidReference(format!(
                    "Security check failed: unexpected SQLite table '{obj_name}' in pack."
                )));
            }
            tables.insert(obj_name);
        }
    }

    for required in ["pack_manifest", "books", "verses"] {
        if !tables.contains(required) {
            return Err(BibleError::InvalidReference(format!(
                "Malformed Bible pack: missing required table '{required}'."
            )));
        }
    }

    // Quick SQLite page/B-tree integrity check (never trusts malformed binary bytes).
    let integrity: String = conn.query_row("PRAGMA quick_check(10);", [], |r| r.get(0))?;
    if !integrity.eq_ignore_ascii_case("ok") {
        return Err(BibleError::InvalidReference(format!(
            "Corrupted Bible pack detected by SQLite integrity check: {integrity}"
        )));
    }

    Ok(())
}

#[expect(clippy::too_many_lines, reason = "sequential manifest and canonical SHA-256 verification")]
fn load_and_verify_manifest_and_content(
    conn: &Connection,
    size_bytes: u64,
    file_sha256: String,
) -> Result<(WorldPackManifest, Vec<String>), BibleError> {
    let mut raw_kv: HashMap<String, String> = HashMap::new();
    {
        let mut stmt = conn.prepare("SELECT key, value FROM pack_manifest")?;
        let mut rows = stmt.query([])?;
        while let Some(row) = rows.next()? {
            let k: String = row.get(0)?;
            let v: String = row.get(1)?;
            if raw_kv.len() >= 64 {
                return Err(BibleError::InvalidReference(
                    "Pack manifest contains too many keys.".into(),
                ));
            }
            raw_kv.insert(k, v);
        }
    }

    let req = |k: &str| -> Result<String, BibleError> {
        raw_kv.get(k).cloned().ok_or_else(|| {
            BibleError::InvalidReference(format!("Malformed Bible pack: missing manifest key '{k}'."))
        })
    };

    let schema_version = req("schema_version")?;
    if schema_version != "1" {
        return Err(BibleError::InvalidReference(format!(
            "Unsupported pack schema_version '{schema_version}'."
        )));
    }
    let id = req("id")?;
    validate_pack_id(&id)?;

    let abbreviation = req("abbreviation")?;
    ensure_safe_text("abbreviation", &abbreviation, false)?;
    if abbreviation.len() > 24 {
        return Err(BibleError::InvalidReference(
            "Pack abbreviation is too long (max 24 characters).".into(),
        ));
    }

    let name = req("name")?;
    let language = req("language")?;
    let language_name = req("language_name")?;
    let countries_json = req("countries")?;
    let coverage = req("coverage")?;
    let license_name = req("license_name")?;
    let license_url = raw_kv.get("license_url").cloned().unwrap_or_default();
    let license_text = req("license_text")?;
    let credit_text = req("credit_text")?;
    let source_url = req("source_url")?;
    let release_date = req("release_date")?;
    let pack_version = req("pack_version")?;
    let text_direction = raw_kv
        .get("text_direction")
        .map(|s| s.trim().to_ascii_lowercase())
        .filter(|s| s == "ltr" || s == "rtl")
        .unwrap_or_else(|| "ltr".to_string());
    let cleared_str = req("cleared")?;
    let expected_content_checksum = req("content_checksum")?;

    ensure_safe_text("name", &name, false)?;
    ensure_safe_text("language", &language, false)?;
    ensure_safe_text("language_name", &language_name, false)?;
    ensure_safe_text("license_name", &license_name, false)?;
    if !license_url.is_empty() {
        ensure_safe_text("license_url", &license_url, false)?;
    }
    ensure_safe_text("license_text", &license_text, true)?;
    ensure_safe_text("credit_text", &credit_text, true)?;
    ensure_safe_text("release_date", &release_date, false)?;
    ensure_safe_text("pack_version", &pack_version, false)?;

    if !matches!(
        coverage.to_ascii_lowercase().as_str(),
        "full" | "nt" | "portions"
    ) {
        return Err(BibleError::InvalidReference(format!(
            "Invalid pack coverage '{coverage}' (expected 'full', 'nt', or 'portions')."
        )));
    }

    if !source_url.starts_with("https://") && !source_url.starts_with("http://") {
        return Err(BibleError::InvalidReference(
            "Pack source_url must be an http:// or https:// URL.".into(),
        ));
    }

    if cleared_str != "true" {
        return Err(BibleError::InvalidReference(
            "Refused pack: translation is not marked cleared for distribution.".into(),
        ));
    }

    let countries: Vec<String> = serde_json::from_str(&countries_json).map_err(|e| {
        BibleError::InvalidReference(format!("Invalid countries array in pack manifest: {e}"))
    })?;
    if countries.is_empty()
        || countries
            .iter()
            .any(|c| c.len() != 2 || !c.bytes().all(|b| b.is_ascii_uppercase()))
    {
        return Err(BibleError::InvalidReference(
            "Pack countries must be non-empty ISO-3166 uppercase 2-letter codes.".into(),
        ));
    }

    if expected_content_checksum.len() != 64
        || !expected_content_checksum
            .bytes()
            .all(|b| b.is_ascii_hexdigit())
    {
        return Err(BibleError::InvalidReference(
            "Invalid content_checksum format in pack manifest.".into(),
        ));
    }

    // Compute canonical SHA-256 over manifest fields, ordered books, and ordered verbatim verses.
    let mut hasher = Sha256::new();
    hasher.update(b"LIFESTONE-WORLD-PACK-V1\n");
    for key in MANIFEST_CHECKSUM_KEYS {
        let val = raw_kv.get(key).map_or("", String::as_str);
        write_len_str(&mut hasher, key);
        write_len_str(&mut hasher, val);
    }

    let mut books_vec: Vec<(i32, String, String, String)> = Vec::new();
    {
        let mut stmt = conn.prepare(
            "SELECT book_number, name, abbreviation, testament FROM books ORDER BY book_number ASC",
        )?;
        let mut rows = stmt.query([])?;
        while let Some(row) = rows.next()? {
            if books_vec.len() >= MAX_BOOKS_IN_PACK {
                return Err(BibleError::InvalidReference(
                    "Pack contains more books than allowed.".into(),
                ));
            }
            let num: i32 = row.get(0)?;
            let b_name: String = row.get(1)?;
            let b_abbr: String = row.get(2)?;
            let testament: String = row.get(3)?;
            if !(1..=120).contains(&num) {
                return Err(BibleError::InvalidReference(format!(
                    "Invalid book_number {num} in pack."
                )));
            }
            ensure_safe_text("book name", &b_name, false)?;
            ensure_safe_text("book abbreviation", &b_abbr, false)?;
            if testament != "OT" && testament != "NT" {
                return Err(BibleError::InvalidReference(format!(
                    "Invalid testament '{testament}' for book {b_name}."
                )));
            }
            books_vec.push((num, b_name, b_abbr, testament));
        }
    }

    if books_vec.is_empty() {
        return Err(BibleError::InvalidReference(
            "Malformed Bible pack: pack contains 0 books.".into(),
        ));
    }

    hasher.update(b"BOOKS\n");
    hasher.update(u32::try_from(books_vec.len()).unwrap_or(0).to_be_bytes());
    for (num, b_name, b_abbr, testament) in &books_vec {
        hasher.update(num.to_be_bytes());
        write_len_str(&mut hasher, b_name);
        write_len_str(&mut hasher, b_abbr);
        write_len_str(&mut hasher, testament);
    }

    let verse_count_i64: i64 =
        conn.query_row("SELECT COUNT(*) FROM verses", [], |r| r.get(0))?;
    let verse_count = usize::try_from(verse_count_i64).map_err(|_| {
        BibleError::InvalidReference("Invalid verse count in pack.".into())
    })?;
    if verse_count == 0 || verse_count > MAX_VERSES_IN_PACK {
        return Err(BibleError::InvalidReference(format!(
            "Invalid verse count {verse_count} in pack (expected 1..={MAX_VERSES_IN_PACK})."
        )));
    }

    hasher.update(b"VERSES\n");
    hasher.update(u32::try_from(verse_count).unwrap_or(0).to_be_bytes());
    {
        let mut stmt = conn.prepare(
            "SELECT book_number, chapter, verse, text FROM verses ORDER BY book_number ASC, chapter ASC, verse ASC, id ASC",
        )?;
        let mut rows = stmt.query([])?;
        while let Some(row) = rows.next()? {
            let b_num: i32 = row.get(0)?;
            let ch: i32 = row.get(1)?;
            let vs: i32 = row.get(2)?;
            let txt: String = row.get(3)?;
            if !(1..=120).contains(&b_num) || !(1..=200).contains(&ch) || !(1..=300).contains(&vs) {
                return Err(BibleError::InvalidReference(format!(
                    "Invalid scripture coordinates {b_num}:{ch}:{vs} in pack."
                )));
            }
            if txt.len() > MAX_TEXT_FIELD_BYTES || txt.contains('\0') {
                return Err(BibleError::InvalidReference(format!(
                    "Invalid verse text at {b_num}:{ch}:{vs}."
                )));
            }
            hasher.update(b_num.to_be_bytes());
            hasher.update(ch.to_be_bytes());
            hasher.update(vs.to_be_bytes());
            write_len_str(&mut hasher, &txt);
        }
    }

    let actual_checksum = hex::encode(hasher.finalize());
    if !actual_checksum.eq_ignore_ascii_case(&expected_content_checksum) {
        return Err(BibleError::InvalidReference(
            "Pack checksum verification failed: content appears corrupted or tampered with."
                .into(),
        ));
    }

    let sample_books = books_vec
        .iter()
        .take(5)
        .map(|(_, name, _, _)| name.clone())
        .collect();

    Ok((
        WorldPackManifest {
            schema_version,
            id,
            abbreviation,
            name,
            language,
            language_name,
            countries,
            coverage,
            license_name,
            license_url,
            license_text,
            credit_text,
            source_url,
            release_date,
            pack_version,
            text_direction,
            cleared: true,
            content_checksum: actual_checksum,
            size_bytes,
            file_sha256,
            book_count: books_vec.len(),
            verse_count,
        },
        sample_books,
    ))
}

/// Inspect and strictly validate an untrusted `SQLite` pack file (e.g. from USB or `WhatsApp`)
/// before importing or mounting it into Lifestone.
pub fn inspect_and_validate_pack_file(path: &Path) -> Result<WorldPackInspection, BibleError> {
    let (file_sha256, size_bytes) = compute_file_sha256(path)?;
    let conn = open_hardened_readonly_sqlite(path)?;
    audit_sqlite_schema(&conn)?;
    let (manifest, sample_books) =
        load_and_verify_manifest_and_content(&conn, size_bytes, file_sha256)?;
    Ok(WorldPackInspection {
        manifest,
        sample_books,
    })
}

/// Normalize a user search query in Rust so diacritics/punctuation match the separate
/// normalized search index (`verses_search_fts`) cleanly while display output stays untouched.
fn sanitize_search_tokens(query: &str) -> Vec<String> {
    query
        .split_whitespace()
        .map(|w| {
            w.chars()
                .filter(|c| c.is_alphanumeric())
                .collect::<String>()
        })
        .filter(|w| !w.is_empty())
        .take(12)
        .collect()
}

impl WorldPackDb {
    pub fn open_validated(path: &Path) -> Result<Self, BibleError> {
        let (file_sha256, size_bytes) = compute_file_sha256(path)?;
        let conn = open_hardened_readonly_sqlite(path)?;
        audit_sqlite_schema(&conn)?;
        let (manifest, _) =
            load_and_verify_manifest_and_content(&conn, size_bytes, file_sha256)?;
        let synthetic_id = synthetic_translation_id(&manifest.id);

        Ok(Self {
            conn: Mutex::new(conn),
            manifest,
            synthetic_id,
        })
    }

    pub fn to_translation(&self) -> Translation {
        Translation {
            id: self.synthetic_id,
            abbreviation: self.manifest.abbreviation.clone(),
            title: self.manifest.name.clone(),
            language: self.manifest.language.clone(),
            is_copyrighted: false,
            is_downloaded: true,
        }
    }

    pub fn list_books(&self) -> Result<Vec<Book>, BibleError> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| BibleError::Internal(e.to_string()))?;
        let mut stmt = conn.prepare(
            "SELECT id, book_number, name, abbreviation, testament FROM books ORDER BY book_number ASC",
        )?;
        let tid = self.synthetic_id;
        let rows = stmt.query_map([], |row| {
            Ok(Book {
                id: row.get(0)?,
                translation_id: tid,
                book_number: row.get(1)?,
                name: row.get(2)?,
                abbreviation: row.get(3)?,
                testament: row.get(4)?,
            })
        })?;
        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }

    pub fn get_chapter(&self, book_number: i32, chapter: i32) -> Result<Vec<Verse>, BibleError> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| BibleError::Internal(e.to_string()))?;
        let mut stmt = conn.prepare(
            "SELECT id, book_number, book_name, book_abbreviation, chapter, verse, text \
             FROM verses \
             WHERE book_number = ?1 AND chapter = ?2 \
             ORDER BY verse ASC",
        )?;
        let tid = self.synthetic_id;
        let rows = stmt.query_map(rusqlite::params![book_number, chapter], |row| {
            Ok(Verse {
                id: row.get(0)?,
                translation_id: tid,
                book_number: row.get(1)?,
                book_name: row.get(2)?,
                book_abbreviation: row.get(3)?,
                chapter: row.get(4)?,
                verse: row.get(5)?,
                text: row.get(6)?,
            })
        })?;
        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }

    pub fn get_verse(
        &self,
        book_number: i32,
        chapter: i32,
        verse: i32,
    ) -> Result<Option<Verse>, BibleError> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| BibleError::Internal(e.to_string()))?;
        let mut stmt = conn.prepare(
            "SELECT id, book_number, book_name, book_abbreviation, chapter, verse, text \
             FROM verses \
             WHERE book_number = ?1 AND chapter = ?2 AND verse = ?3",
        )?;
        let tid = self.synthetic_id;
        let mut rows = stmt.query_map(rusqlite::params![book_number, chapter, verse], |row| {
            Ok(Verse {
                id: row.get(0)?,
                translation_id: tid,
                book_number: row.get(1)?,
                book_name: row.get(2)?,
                book_abbreviation: row.get(3)?,
                chapter: row.get(4)?,
                verse: row.get(5)?,
                text: row.get(6)?,
            })
        })?;
        match rows.next() {
            Some(row) => Ok(Some(row?)),
            None => Ok(None),
        }
    }

    pub fn load_verses_for_search(&self) -> Result<Vec<SearchVerse>, BibleError> {
        let conn = self
            .conn
            .lock()
            .map_err(|e| BibleError::Internal(e.to_string()))?;
        let mut stmt = conn.prepare(
            "SELECT book_number, book_name, chapter, verse, text \
             FROM verses \
             ORDER BY book_number ASC, chapter ASC, verse ASC",
        )?;
        let rows = stmt.query_map([], |row| {
            Ok(SearchVerse {
                book_number: row.get(0)?,
                book_name: row.get(1)?,
                chapter: row.get(2)?,
                verse: row.get(3)?,
                text: row.get(4)?,
            })
        })?;
        Ok(rows.collect::<Result<Vec<_>, _>>()?)
    }

    /// Search verses in this pack using the separate normalized search FTS table when present,
    /// returning exact published display text from `verses.text`.
    pub fn search_verses(&self, query: &str, limit: usize) -> Result<Vec<Verse>, BibleError> {
        let tokens = sanitize_search_tokens(query);
        if tokens.is_empty() {
            return Ok(vec![]);
        }
        let conn = self
            .conn
            .lock()
            .map_err(|e| BibleError::Internal(e.to_string()))?;
        let tid = self.synthetic_id;
        #[expect(clippy::cast_possible_wrap, reason = "limit fits safely in i64")]
        let limit_i64 = limit.min(200) as i64;

        let has_fts: bool = conn
            .query_row(
                "SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='verses_search_fts')",
                [],
                |r| r.get(0),
            )
            .unwrap_or(false);

        if has_fts {
            let fts_expr = tokens
                .iter()
                .map(|t| format!("\"{t}\""))
                .collect::<Vec<_>>()
                .join(" ");
            let mut stmt = conn.prepare(
                "SELECT v.id, v.book_number, v.book_name, v.book_abbreviation, v.chapter, v.verse, v.text \
                 FROM verses_search_fts fts \
                 JOIN verses v ON v.id = fts.rowid \
                 WHERE verses_search_fts MATCH ?1 \
                 LIMIT ?2",
            )?;
            let rows = stmt.query_map(rusqlite::params![fts_expr, limit_i64], |row| {
                Ok(Verse {
                    id: row.get(0)?,
                    translation_id: tid,
                    book_number: row.get(1)?,
                    book_name: row.get(2)?,
                    book_abbreviation: row.get(3)?,
                    chapter: row.get(4)?,
                    verse: row.get(5)?,
                    text: row.get(6)?,
                })
            })?;
            return Ok(rows.collect::<Result<Vec<_>, _>>()?);
        }

        let pattern = format!("%{}%", tokens.join("%"));
        let mut stmt = conn.prepare(
            "SELECT id, book_number, book_name, book_abbreviation, chapter, verse, text \
             FROM verses WHERE text LIKE ?1 LIMIT ?2",
        )?;
        let rows = stmt.query_map(rusqlite::params![pattern, limit_i64], |row| {
            Ok(Verse {
                id: row.get(0)?,
                translation_id: tid,
                book_number: row.get(1)?,
                book_name: row.get(2)?,
                book_abbreviation: row.get(3)?,
                chapter: row.get(4)?,
                verse: row.get(5)?,
                text: row.get(6)?,
            })
        })?;
        rows.collect::<Result<Vec<_>, _>>().map_err(Into::into)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn temp_pack_path(name: &str) -> PathBuf {
        let mut p = std::env::temp_dir();
        let nanos = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map_or(0, |d| d.as_nanos());
        p.push(format!("lifestone_world_pack_test_{name}_{nanos}.sqlite"));
        p
    }

    fn build_test_pack_file(
        path: &Path,
        pack_id: &str,
        coverage: &str,
        books: &[(i32, &str, &str, &str)],
        verses: &[(i32, i32, i32, &str, &str, &str)],
        cleared: &str,
    ) {
        let conn = Connection::open(path).unwrap();
        conn.execute_batch(
            "CREATE TABLE pack_manifest (key TEXT PRIMARY KEY, value TEXT NOT NULL);
             CREATE TABLE books (id INTEGER PRIMARY KEY, book_number INTEGER NOT NULL UNIQUE, name TEXT NOT NULL, abbreviation TEXT NOT NULL, testament TEXT NOT NULL);
             CREATE TABLE verses (id INTEGER PRIMARY KEY, book_number INTEGER NOT NULL, book_name TEXT NOT NULL, book_abbreviation TEXT NOT NULL, chapter INTEGER NOT NULL, verse INTEGER NOT NULL, text TEXT NOT NULL);
             CREATE TABLE verses_search (verse_id INTEGER PRIMARY KEY REFERENCES verses(id), search_text TEXT NOT NULL);
             CREATE VIRTUAL TABLE verses_search_fts USING fts5(search_text, content='verses_search', content_rowid='verse_id', tokenize='unicode61 remove_diacritics 2');",
        )
        .unwrap();

        let kv = [
            ("schema_version", "1"),
            ("id", pack_id),
            ("abbreviation", "TST"),
            ("name", "Test Clear Translation"),
            ("language", "yo"),
            ("language_name", "Yorùbá"),
            ("countries", "[\"NG\",\"BJ\"]"),
            ("coverage", coverage),
            ("license_name", "Public Domain"),
            ("license_text", "This translation is dedicated to the Public Domain."),
            ("credit_text", "Public Domain Test Edition — Published by Test Society."),
            ("source_url", "https://example.org/test-pack"),
            ("release_date", "2026-11-23"),
            ("pack_version", "1.0.0"),
            ("cleared", cleared),
        ];

        for (k, v) in kv {
            conn.execute(
                "INSERT INTO pack_manifest (key, value) VALUES (?1, ?2)",
                rusqlite::params![k, v],
            )
            .unwrap();
        }
        for (num, name, abbr, test) in books {
            conn.execute(
                "INSERT INTO books (book_number, name, abbreviation, testament) VALUES (?1, ?2, ?3, ?4)",
                rusqlite::params![num, name, abbr, test],
            )
            .unwrap();
        }
        for (b_num, ch, vs, b_name, b_abbr, txt) in verses {
            conn.execute(
                "INSERT INTO verses (book_number, book_name, book_abbreviation, chapter, verse, text) VALUES (?1, ?2, ?3, ?4, ?5, ?6)",
                rusqlite::params![b_num, b_name, b_abbr, ch, vs, txt],
            )
            .unwrap();
            let id = conn.last_insert_rowid();
            conn.execute(
                "INSERT INTO verses_search (verse_id, search_text) VALUES (?1, ?2)",
                rusqlite::params![id, txt],
            )
            .unwrap();
        }
        conn.execute_batch(
            "INSERT INTO verses_search_fts(verses_search_fts) VALUES('rebuild');",
        )
        .unwrap();

        let mut hasher = Sha256::new();
        hasher.update(b"LIFESTONE-WORLD-PACK-V1\n");
        let kv_map: HashMap<&str, &str> = kv.into_iter().collect();
        for key in MANIFEST_CHECKSUM_KEYS {
            write_len_str(&mut hasher, key);
            write_len_str(&mut hasher, kv_map.get(key).copied().unwrap_or(""));
        }
        let mut sorted_books = books.to_vec();
        sorted_books.sort_by_key(|b| b.0);
        hasher.update(b"BOOKS\n");
        hasher.update((sorted_books.len() as u32).to_be_bytes());
        for (num, b_name, b_abbr, test) in sorted_books {
            hasher.update(num.to_be_bytes());
            write_len_str(&mut hasher, b_name);
            write_len_str(&mut hasher, b_abbr);
            write_len_str(&mut hasher, test);
        }
        let mut sorted_verses = verses.to_vec();
        sorted_verses.sort_by_key(|v| (v.0, v.1, v.2));
        hasher.update(b"VERSES\n");
        hasher.update((sorted_verses.len() as u32).to_be_bytes());
        for (b_num, ch, vs, _, _, txt) in sorted_verses {
            hasher.update(b_num.to_be_bytes());
            hasher.update(ch.to_be_bytes());
            hasher.update(vs.to_be_bytes());
            write_len_str(&mut hasher, txt);
        }
        let checksum = hex::encode(hasher.finalize());
        conn.execute(
            "INSERT INTO pack_manifest (key, value) VALUES ('content_checksum', ?1)",
            rusqlite::params![checksum],
        )
        .unwrap();
    }

    #[test]
    fn valid_partial_nt_pack_opens_searches_and_preserves_display_text() {
        let p = temp_pack_path("valid_nt");
        let display_text = "[Nítorí Ọlọ́run fẹ́ aráyé tó bẹ́ẹ̀ gẹ́ẹ́...]";
        build_test_pack_file(
            &p,
            "yor-test-nt",
            "NT",
            &[(43, "Jòhánù", "Joh", "NT")],
            &[(43, 3, 16, "Jòhánù", "Joh", display_text)],
            "true",
        );

        let pack = WorldPackDb::open_validated(&p).unwrap();
        assert!(pack.synthetic_id >= WORLD_TRANSLATION_ID_BASE);
        assert_eq!(pack.manifest.coverage, "NT");

        let books = pack.list_books().unwrap();
        assert_eq!(books.len(), 1);
        assert_eq!(books[0].book_number, 43);
        assert_eq!(books[0].name, "Jòhánù");

        // Accent-insensitive search finds diacritic verse while returning exact display text
        let hits = pack.search_verses("Olorun fe araye", 10).unwrap();
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].text, display_text);

        let _ = std::fs::remove_file(&p);
    }

    #[test]
    fn rejects_tampered_verse_checksum() {
        let p = temp_pack_path("tampered");
        build_test_pack_file(
            &p,
            "yor-tampered",
            "portions",
            &[(43, "Jòhánù", "Joh", "NT")],
            &[(43, 3, 16, "Jòhánù", "Joh", "Original text")],
            "true",
        );
        {
            let conn = Connection::open(&p).unwrap();
            conn.execute("UPDATE verses SET text = 'Modified text'", [])
                .unwrap();
        }
        let err = inspect_and_validate_pack_file(&p).unwrap_err();
        assert!(err.to_string().contains("checksum"));
        let _ = std::fs::remove_file(&p);
    }

    #[test]
    fn rejects_sql_trigger_or_view_attack() {
        let p = temp_pack_path("trigger");
        build_test_pack_file(
            &p,
            "yor-trigger",
            "portions",
            &[(43, "Jòhánù", "Joh", "NT")],
            &[(43, 3, 16, "Jòhánù", "Joh", "Safe verse")],
            "true",
        );
        {
            let conn = Connection::open(&p).unwrap();
            conn.execute_batch(
                "CREATE TRIGGER evil_trig AFTER INSERT ON verses BEGIN SELECT 1; END;",
            )
            .unwrap();
        }
        let err = inspect_and_validate_pack_file(&p).unwrap_err();
        assert!(err.to_string().contains("disallowed SQL trigger"));
        let _ = std::fs::remove_file(&p);
    }

    #[test]
    fn rejects_non_sqlite_and_uncleared_packs() {
        let fake = temp_pack_path("fake");
        std::fs::write(&fake, vec![b'X'; 1024]).unwrap();
        let err = inspect_and_validate_pack_file(&fake).unwrap_err();
        assert!(err.to_string().contains("not a SQLite 3"));
        let _ = std::fs::remove_file(&fake);

        let uncleared = temp_pack_path("uncleared");
        build_test_pack_file(
            &uncleared,
            "yor-uncleared",
            "portions",
            &[(43, "Jòhánù", "Joh", "NT")],
            &[(43, 3, 16, "Jòhánù", "Joh", "Safe verse")],
            "false",
        );
        let err2 = inspect_and_validate_pack_file(&uncleared).unwrap_err();
        assert!(err2.to_string().contains("not marked cleared"));
        let _ = std::fs::remove_file(&uncleared);
    }
}
