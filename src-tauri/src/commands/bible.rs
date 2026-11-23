#![expect(clippy::needless_pass_by_value, reason = "Tauri command extractors require pass-by-value")]

use std::sync::Mutex;
use serde::Serialize;
use tauri::State;

use crate::state::AppState;
use lifestone_bible::{Book, CrossReference, Translation, Verse, WORLD_TRANSLATION_ID_BASE};

pub fn list_translations_inner(app_state: &mut AppState) -> Result<Vec<Translation>, String> {
    if app_state.is_world_mode() {
        return Ok(app_state.world_translations_for_active_language());
    }
    let db = app_state.get_or_load_bible_db()?;
    db.list_translations().map_err(|e| e.to_string())
}

pub fn list_books_inner(
    app_state: &mut AppState,
    translation_id: i64,
) -> Result<Vec<Book>, String> {
    if app_state.is_world_mode() {
        if translation_id <= 0 {
            return Ok(Vec::new());
        }
        return app_state
            .world_pack_by_synthetic_id(translation_id)
            .ok_or_else(|| format!("World Mode pack translation ID {translation_id} not loaded"))?
            .list_books()
            .map_err(|e| e.to_string());
    }
    if translation_id >= WORLD_TRANSLATION_ID_BASE {
        return Err(format!(
            "Translation ID {translation_id} belongs to World Mode while World Mode is off"
        ));
    }
    let db = app_state.get_or_load_bible_db()?;
    db.list_books(translation_id).map_err(|e| e.to_string())
}

pub fn get_chapter_inner(
    app_state: &mut AppState,
    translation_id: i64,
    book_number: i32,
    chapter: i32,
) -> Result<Vec<Verse>, String> {
    if app_state.is_world_mode() {
        if translation_id <= 0 {
            return Ok(Vec::new());
        }
        return app_state
            .world_pack_by_synthetic_id(translation_id)
            .ok_or_else(|| format!("World Mode pack translation ID {translation_id} not loaded"))?
            .get_chapter(book_number, chapter)
            .map_err(|e| e.to_string());
    }
    if translation_id >= WORLD_TRANSLATION_ID_BASE {
        return Err(format!(
            "Translation ID {translation_id} belongs to World Mode while World Mode is off"
        ));
    }
    let db = app_state.get_or_load_bible_db()?;
    db.get_chapter(translation_id, book_number, chapter)
        .map_err(|e| e.to_string())
}

pub fn get_verse_inner(
    app_state: &mut AppState,
    translation_id: i64,
    book_number: i32,
    chapter: i32,
    verse: i32,
) -> Result<Option<Verse>, String> {
    if app_state.is_world_mode() {
        if translation_id <= 0 {
            return Ok(None);
        }
        return app_state
            .world_pack_by_synthetic_id(translation_id)
            .ok_or_else(|| format!("World Mode pack translation ID {translation_id} not loaded"))?
            .get_verse(book_number, chapter, verse)
            .map_err(|e| e.to_string());
    }
    if translation_id >= WORLD_TRANSLATION_ID_BASE {
        return Err(format!(
            "Translation ID {translation_id} belongs to World Mode while World Mode is off"
        ));
    }
    let db = app_state.get_or_load_bible_db()?;
    db.get_verse(translation_id, book_number, chapter, verse)
        .map_err(|e| e.to_string())
}

pub fn search_verses_inner(
    app_state: &mut AppState,
    query: &str,
    translation_id: i64,
    limit: usize,
) -> Result<Vec<Verse>, String> {
    if app_state.is_world_mode() {
        if translation_id <= 0 {
            return Ok(Vec::new());
        }
        return app_state
            .world_pack_by_synthetic_id(translation_id)
            .ok_or_else(|| format!("World Mode pack translation ID {translation_id} not loaded"))?
            .search_verses(query, limit)
            .map_err(|e| e.to_string());
    }
    if translation_id >= WORLD_TRANSLATION_ID_BASE {
        return Err(format!(
            "Translation ID {translation_id} belongs to World Mode while World Mode is off"
        ));
    }
    let db = app_state.get_or_load_bible_db()?;
    db.search_verses(query, translation_id, limit)
        .map_err(|e| e.to_string())
}

pub fn get_active_translation_inner(app_state: &AppState) -> i64 {
    if app_state.is_world_mode() {
        return app_state.active_world_pack().map_or(0, |p| p.synthetic_id);
    }
    app_state.active_translation_id
}

pub fn set_active_translation_inner(
    app_state: &mut AppState,
    translation_id: i64,
) -> Result<i64, String> {
    if app_state.is_world_mode() {
        if translation_id <= 0 {
            app_state.active_world_pack_id = None;
            return Ok(0);
        }
        let pack_id = app_state
            .world_pack_by_synthetic_id(translation_id)
            .map(|p| p.manifest.id.clone())
            .ok_or_else(|| format!("World Mode translation ID {translation_id} not found"))?;
        app_state.active_world_pack_id = Some(pack_id);
        log::info!("[WORLD] Active World Mode pack set to synthetic ID {translation_id}");
        return Ok(translation_id);
    }

    if translation_id >= WORLD_TRANSLATION_ID_BASE {
        return Err(format!(
            "World Mode translation ID {translation_id} cannot be activated while World Mode is off"
        ));
    }

    if let Ok(db) = app_state.get_or_load_bible_db() {
        let translations = db.list_translations().map_err(|e| e.to_string())?;
        if !translations.iter().any(|t| t.id == translation_id) {
            return Err(format!("Translation ID {translation_id} not found"));
        }
    }
    app_state.active_translation_id = translation_id;
    log::info!("[BIBLE] Active translation set to ID {translation_id}");
    Ok(translation_id)
}

#[tauri::command]
pub fn list_translations(
    state: State<'_, Mutex<AppState>>,
) -> Result<Vec<Translation>, String> {
    let mut app_state = state.lock().map_err(|e| e.to_string())?;
    list_translations_inner(&mut app_state)
}

#[tauri::command]
pub fn list_books(
    state: State<'_, Mutex<AppState>>,
    translation_id: i64,
) -> Result<Vec<Book>, String> {
    let mut app_state = state.lock().map_err(|e| e.to_string())?;
    list_books_inner(&mut app_state, translation_id)
}

#[tauri::command]
pub fn get_chapter(
    state: State<'_, Mutex<AppState>>,
    translation_id: i64,
    book_number: i32,
    chapter: i32,
) -> Result<Vec<Verse>, String> {
    let mut app_state = state.lock().map_err(|e| e.to_string())?;
    get_chapter_inner(&mut app_state, translation_id, book_number, chapter)
}

#[tauri::command]
pub fn get_verse(
    state: State<'_, Mutex<AppState>>,
    translation_id: i64,
    book_number: i32,
    chapter: i32,
    verse: i32,
) -> Result<Option<Verse>, String> {
    let mut app_state = state.lock().map_err(|e| e.to_string())?;
    get_verse_inner(&mut app_state, translation_id, book_number, chapter, verse)
}

#[tauri::command]
pub fn search_verses(
    state: State<'_, Mutex<AppState>>,
    query: String,
    translation_id: i64,
    limit: usize,
) -> Result<Vec<Verse>, String> {
    let mut app_state = state.lock().map_err(|e| e.to_string())?;
    search_verses_inner(&mut app_state, &query, translation_id, limit)
}

#[tauri::command]
pub fn get_cross_references(
    state: State<'_, Mutex<AppState>>,
    book_number: i32,
    chapter: i32,
    verse: i32,
) -> Result<Vec<CrossReference>, String> {
    let mut app_state = state.lock().map_err(|e| e.to_string())?;
    let db = app_state.get_or_load_bible_db()?;
    db.get_cross_references(book_number, chapter, verse)
        .map_err(|e| e.to_string())
}

/// Get the active translation ID
#[tauri::command]
pub fn get_active_translation(
    state: State<'_, Mutex<AppState>>,
) -> Result<i64, String> {
    let app_state = state.lock().map_err(|e| e.to_string())?;
    Ok(get_active_translation_inner(&app_state))
}

/// Set the active translation by ID
#[tauri::command]
pub fn set_active_translation(
    state: State<'_, Mutex<AppState>>,
    translation_id: i64,
) -> Result<i64, String> {
    let mut app_state = state.lock().map_err(|e| e.to_string())?;
    set_active_translation_inner(&mut app_state, translation_id)
}

/// Force a reload of the Bible database from disk
#[tauri::command]
pub fn reload_bible_db(
    state: State<'_, Mutex<AppState>>,
) -> Result<bool, String> {
    let mut app_state = state.lock().map_err(|e| e.to_string())?;
    app_state.bible_db = None;
    let _ = app_state.get_or_load_bible_db()?;
    log::info!("[BIBLE] Bible database reloaded successfully");
    Ok(true)
}

#[derive(Serialize)]
pub struct VerseSearchRow {
    pub book_number: i32,
    pub book_name: String,
    pub chapter: i32,
    pub verse: i32,
    pub text: String,
}

#[tauri::command]
pub fn get_translation_verses_for_search(
    state: State<'_, Mutex<AppState>>,
    translation_id: i64,
) -> Result<Vec<VerseSearchRow>, String> {
    let mut app_state = state.lock().map_err(|e| e.to_string())?;

    if app_state.is_world_mode() {
        if translation_id <= 0 {
            return Ok(Vec::new());
        }
        return app_state
            .world_pack_by_synthetic_id(translation_id)
            .ok_or_else(|| format!("World Mode pack translation ID {translation_id} not loaded"))?
            .load_verses_for_search()
            .map(|rows| {
                rows.into_iter()
                    .map(|v| VerseSearchRow {
                        book_number: v.book_number,
                        book_name: v.book_name,
                        chapter: v.chapter,
                        verse: v.verse,
                        text: v.text,
                    })
                    .collect()
            })
            .map_err(|e| e.to_string());
    }

    if translation_id >= WORLD_TRANSLATION_ID_BASE {
        return Err(format!(
            "Translation ID {translation_id} belongs to World Mode while World Mode is off"
        ));
    }

    let db = app_state.get_or_load_bible_db()?;

    db.load_translation_verses_for_search(translation_id)
        .map(|rows| {
            rows.into_iter()
                .map(|v| VerseSearchRow {
                    book_number: v.book_number,
                    book_name: v.book_name,
                    chapter: v.chapter,
                    verse: v.verse,
                    text: v.text,
                })
                .collect()
        })
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use lifestone_bible::{BibleDb, WorldPackDb};
    use rusqlite::Connection;
    use sha2::{Digest, Sha256};

    #[test]
    fn world_mode_isolation_never_mixes_default_and_world_translations() {
        let mut state = AppState::new();
        let db_path = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../data/lifestone.db");
        state.bible_db = Some(BibleDb::open(&db_path).expect("lifestone.db exists"));

        let tmp = std::env::temp_dir().join(format!("lifestone-bible-cmd-iso-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&tmp);
        std::fs::create_dir_all(&tmp).unwrap();
        let pack_path = tmp.join("yor-iso.sqlite");
        {
            let conn = Connection::open(&pack_path).unwrap();
            conn.execute_batch(
                "CREATE TABLE pack_manifest (key TEXT PRIMARY KEY, value TEXT NOT NULL);
                 CREATE TABLE books (id INTEGER PRIMARY KEY, book_number INTEGER NOT NULL UNIQUE, name TEXT NOT NULL, abbreviation TEXT NOT NULL, testament TEXT NOT NULL);
                 CREATE TABLE verses (id INTEGER PRIMARY KEY, book_number INTEGER NOT NULL, book_name TEXT NOT NULL, book_abbreviation TEXT NOT NULL, chapter INTEGER NOT NULL, verse INTEGER NOT NULL, text TEXT NOT NULL);
                 CREATE TABLE verses_search (id INTEGER PRIMARY KEY, book_number INTEGER NOT NULL, chapter INTEGER NOT NULL, verse INTEGER NOT NULL, search_text TEXT NOT NULL);
                 CREATE VIRTUAL TABLE verses_search_fts USING fts5(search_text, content='verses_search', content_rowid='id');",
            ).unwrap();
            conn.execute("INSERT INTO books VALUES (1, 43, 'Jòhánù', 'Joh', 'NT')", []).unwrap();
            conn.execute("INSERT INTO verses VALUES (1, 43, 'Jòhánù', 'Joh', 3, 16, 'Nítorí Ọlọ́run')", []).unwrap();
            conn.execute("INSERT INTO verses_search VALUES (1, 43, 3, 16, 'nitori olorun')", []).unwrap();
            conn.execute("INSERT INTO verses_search_fts(verses_search_fts) VALUES('rebuild')", []).unwrap();

            let pairs = [
                ("schema_version", "1"),
                ("id", "yor-iso"),
                ("abbreviation", "YOR"),
                ("name", "Biblica Open Yoruba"),
                ("language", "yo"),
                ("language_name", "Yorùbá"),
                ("countries", "[\"NG\"]"),
                ("coverage", "portions"),
                ("license_name", "CC BY-SA 4.0"),
                ("license_text", "CC BY-SA 4.0 License"),
                ("credit_text", "Biblica Open Yoruba (CC BY-SA 4.0)"),
                ("source_url", "https://open.bible"),
                ("release_date", "2026-01-01"),
                ("pack_version", "1.0.0"),
                ("cleared", "true"),
            ];
            for (k, v) in pairs {
                conn.execute("INSERT INTO pack_manifest VALUES (?1, ?2)", [k, v]).unwrap();
            }
            let mut h = Sha256::new();
            h.update(b"LIFESTONE-WORLD-PACK-V1\n");
            let ws = |hasher: &mut Sha256, s: &str| {
                hasher.update(u32::try_from(s.len()).unwrap().to_be_bytes());
                hasher.update(s.as_bytes());
            };
            for (k, v) in pairs { ws(&mut h, k); ws(&mut h, v); }
            h.update(b"BOOKS\n"); h.update(1u32.to_be_bytes()); h.update(43i32.to_be_bytes());
            ws(&mut h, "Jòhánù"); ws(&mut h, "Joh"); ws(&mut h, "NT");
            h.update(b"VERSES\n"); h.update(1u32.to_be_bytes()); h.update(43i32.to_be_bytes());
            h.update(3i32.to_be_bytes()); h.update(16i32.to_be_bytes()); ws(&mut h, "Nítorí Ọlọ́run");
            let digest = hex::encode(h.finalize());
            conn.execute("INSERT INTO pack_manifest VALUES ('content_checksum', ?1)", [&digest]).unwrap();
        }

        let pack = WorldPackDb::open_validated(&pack_path).unwrap();
        let syn_id = pack.synthetic_id;
        assert!(syn_id >= WORLD_TRANSLATION_ID_BASE);
        state.insert_world_pack(pack);

        // Default Mode: only default translations (IDs 1..=11), never synthetic pack IDs
        let default_list = list_translations_inner(&mut state).unwrap();
        assert!(default_list.iter().all(|t| t.id < WORLD_TRANSLATION_ID_BASE));
        assert_eq!(get_active_translation_inner(&state), 1);
        assert!(set_active_translation_inner(&mut state, syn_id).is_err());

        // Toggle World Mode ON for Yoruba
        state.world_mode_enabled = true;
        state.world_language = Some("yo".to_string());
        let world_list = list_translations_inner(&mut state).unwrap();
        assert_eq!(world_list.len(), 1);
        assert_eq!(world_list[0].id, syn_id);
        assert_eq!(world_list[0].abbreviation, "YOR");
        assert_eq!(get_active_translation_inner(&state), syn_id);

        // Partial NT pack returns empty chapter for missing OT book (Genesis 1) without error
        assert!(get_chapter_inner(&mut state, syn_id, 1, 1).unwrap().is_empty());
        assert_eq!(get_chapter_inner(&mut state, syn_id, 43, 3).unwrap().len(), 1);

        // Toggle World Mode OFF: default active translation 1 untouched!
        state.world_mode_enabled = false;
        assert_eq!(get_active_translation_inner(&state), 1);

        let _ = std::fs::remove_dir_all(&tmp);
    }
}
