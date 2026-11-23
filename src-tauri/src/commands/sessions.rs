use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::path::{Component, Path, PathBuf};
use tauri::Manager;

const SESSIONS_ROOT_DIR_NAME: &str = "Lifestone Sessions";
const SESSION_MANIFEST_FILE: &str = "session.json";
const SESSION_MEDIA_DIR: &str = "media";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionMediaItem {
    pub id: String,
    #[serde(rename = "type")]
    pub media_type: String,
    pub path: String,
    pub name: String,
    #[serde(default)]
    pub created_at: u64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub playback_mode: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub is_muted: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub relative_media_file: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionSummary {
    pub id: String,
    pub name: String,
    pub date_label: String,
    pub folder_name: String,
    pub folder_path: String,
    pub created_at: u64,
    pub updated_at: u64,
    pub media_count: usize,
    pub pinned_count: usize,
    pub detections_count: usize,
    pub active_translation_id: Option<i64>,
    #[serde(default)]
    pub world_mode_enabled: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub world_pack_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub world_language: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub world_country: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedSessionData {
    pub id: String,
    pub name: String,
    pub date_label: String,
    pub folder_name: String,
    pub folder_path: String,
    pub created_at: u64,
    pub updated_at: u64,
    #[serde(default)]
    pub active_translation_id: Option<i64>,
    #[serde(default)]
    pub world_mode_enabled: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub world_pack_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub world_language: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub world_country: Option<String>,
    #[serde(default)]
    pub media_items: Vec<SessionMediaItem>,
    #[serde(default)]
    pub pinned_scriptures: Vec<serde_json::Value>,
    #[serde(default)]
    pub detections: Vec<serde_json::Value>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveSessionPayload {
    pub id: Option<String>,
    pub name: String,
    pub date_label: String,
    pub time_label: String,
    pub existing_folder_name: Option<String>,
    pub created_at: Option<u64>,
    pub updated_at: u64,
    pub active_translation_id: Option<i64>,
    #[serde(default)]
    pub world_mode_enabled: bool,
    #[serde(default)]
    pub world_pack_id: Option<String>,
    #[serde(default)]
    pub world_language: Option<String>,
    #[serde(default)]
    pub world_country: Option<String>,
    pub media_items: Vec<SessionMediaItem>,
    pub pinned_scriptures: Vec<serde_json::Value>,
    pub detections: Vec<serde_json::Value>,
}

fn resolve_sessions_root(app: &tauri::AppHandle) -> Result<PathBuf, String> {
    let desktop = app
        .path()
        .desktop_dir()
        .or_else(|_| app.path().home_dir().map(|h| h.join("Desktop")))
        .map_err(|e| format!("Could not resolve Desktop directory: {e}"))?;

    let root = desktop.join(SESSIONS_ROOT_DIR_NAME);
    fs::create_dir_all(&root)
        .map_err(|e| format!("Failed to create '{}' on Desktop: {e}", root.display()))?;
    Ok(root)
}

fn sanitize_segment(raw: &str, fallback: &str) -> String {
    let cleaned: String = raw
        .trim()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '-' || c == '_' {
                c
            } else if c.is_whitespace() {
                '-'
            } else {
                '_'
            }
        })
        .collect();

    let collapsed: String = cleaned
        .split('-')
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("-")
        .trim_matches(['_', '-', '.'])
        .chars()
        .take(48)
        .collect();

    if collapsed.is_empty() {
        fallback.to_string()
    } else {
        collapsed
    }
}

fn validate_folder_name(folder_name: &str) -> Result<(), String> {
    if folder_name.is_empty() || folder_name.len() > 140 {
        return Err("Invalid session folder name.".to_string());
    }
    let mut comps = Path::new(folder_name).components();
    match (comps.next(), comps.next()) {
        (Some(Component::Normal(_)), None) => Ok(()),
        _ => Err("Session folder name must be a single valid directory name.".to_string()),
    }
}

fn sanitize_filename(raw: &str, idx: usize) -> String {
    let base = Path::new(raw)
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("media");

    let ext = Path::new(base)
        .extension()
        .and_then(|e| e.to_str())
        .map(|e| {
            e.chars()
                .filter(|c| c.is_ascii_alphanumeric())
                .take(10)
                .collect::<String>()
        })
        .filter(|e| !e.is_empty());

    let stem_raw = Path::new(base)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("media");
    let stem = sanitize_segment(stem_raw, &format!("item-{idx}"));

    match ext {
        Some(e) => format!("{stem}.{e}"),
        None => stem,
    }
}

fn choose_unique_folder(root: &Path, base_name: &str) -> String {
    if !root.join(base_name).exists() {
        return base_name.to_string();
    }
    for n in 2..=999 {
        let candidate = format!("{base_name}-{n}");
        if !root.join(&candidate).exists() {
            return candidate;
        }
    }
    format!("{base_name}-latest")
}

fn is_inside_dir(file: &Path, dir: &Path) -> bool {
    match (fs::canonicalize(file), fs::canonicalize(dir)) {
        (Ok(f), Ok(d)) => f.starts_with(&d),
        _ => file.starts_with(dir),
    }
}

fn save_session_in_root(root: &Path, payload: SaveSessionPayload) -> Result<SessionSummary, String> {
    fs::create_dir_all(root)
        .map_err(|e| format!("Failed to ensure sessions directory: {e}"))?;

    let safe_date = sanitize_segment(&payload.date_label, "session");
    let safe_time = sanitize_segment(&payload.time_label, "00-00");
    let safe_title = sanitize_segment(&payload.name, "Service");

    let folder_name = match payload.existing_folder_name.as_deref() {
        Some(existing) if !existing.trim().is_empty() => {
            validate_folder_name(existing)?;
            if root.join(existing).is_dir() {
                existing.to_string()
            } else {
                choose_unique_folder(root, &format!("{safe_date}_{safe_time}_{safe_title}"))
            }
        }
        _ => choose_unique_folder(root, &format!("{safe_date}_{safe_time}_{safe_title}")),
    };

    let session_dir = root.join(&folder_name);
    let media_dir = session_dir.join(SESSION_MEDIA_DIR);
    fs::create_dir_all(&media_dir)
        .map_err(|e| format!("Failed to create session media folder: {e}"))?;

    let mut used_names: HashSet<String> = HashSet::new();
    let mut persisted_media: Vec<SessionMediaItem> = Vec::with_capacity(payload.media_items.len());

    for (idx, item) in payload.media_items.iter().enumerate() {
        let src_path = PathBuf::from(&item.path);
        let mut target_filename = if let Some(rel) = &item.relative_media_file {
            sanitize_filename(rel, idx + 1)
        } else if !item.name.trim().is_empty() {
            sanitize_filename(&item.name, idx + 1)
        } else {
            sanitize_filename(&item.path, idx + 1)
        };

        // Ensure unique target filename inside this session's media/ folder
        if !used_names.insert(target_filename.to_lowercase()) {
            let p = Path::new(&target_filename);
            let stem = p.file_stem().and_then(|s| s.to_str()).unwrap_or("media");
            let ext = p.extension().and_then(|e| e.to_str());
            let mut n = 2usize;
            loop {
                let candidate = match ext {
                    Some(e) => format!("{stem}-{n}.{e}"),
                    None => format!("{stem}-{n}"),
                };
                if used_names.insert(candidate.to_lowercase()) {
                    target_filename = candidate;
                    break;
                }
                n += 1;
            }
        }

        let dest_path = media_dir.join(&target_filename);
        let mut final_path = item.path.clone();
        let mut final_rel: Option<String> = None;

        if src_path.is_file() {
            if is_inside_dir(&src_path, &media_dir) {
                // Already stored in this session's media directory
                final_path = src_path.to_string_lossy().to_string();
                final_rel = src_path
                    .file_name()
                    .and_then(|f| f.to_str())
                    .map(ToString::to_string);
            } else {
                match fs::copy(&src_path, &dest_path) {
                    Ok(_) => {
                        final_path = dest_path.to_string_lossy().to_string();
                        final_rel = Some(target_filename);
                    }
                    Err(e) => {
                        log::warn!(
                            "[sessions] Could not copy media '{}' to '{}': {e}",
                            src_path.display(),
                            dest_path.display()
                        );
                    }
                }
            }
        } else if dest_path.is_file() {
            final_path = dest_path.to_string_lossy().to_string();
            final_rel = Some(target_filename);
        }

        persisted_media.push(SessionMediaItem {
            id: item.id.clone(),
            media_type: item.media_type.clone(),
            path: final_path,
            name: item.name.clone(),
            created_at: item.created_at,
            playback_mode: item.playback_mode.clone(),
            is_muted: item.is_muted,
            relative_media_file: final_rel,
        });
    }

    let session_id = payload
        .id
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| format!("session-{}", payload.updated_at));
    let created_at = payload.created_at.unwrap_or(payload.updated_at);
    let display_name = if payload.name.trim().is_empty() {
        format!("Service ({})", payload.date_label)
    } else {
        payload.name.trim().to_string()
    };

    let data = SavedSessionData {
        id: session_id.clone(),
        name: display_name.clone(),
        date_label: payload.date_label.clone(),
        folder_name: folder_name.clone(),
        folder_path: session_dir.to_string_lossy().to_string(),
        created_at,
        updated_at: payload.updated_at,
        active_translation_id: payload.active_translation_id,
        world_mode_enabled: payload.world_mode_enabled,
        world_pack_id: payload.world_pack_id,
        world_language: payload.world_language,
        world_country: payload.world_country,
        media_items: persisted_media,
        pinned_scriptures: payload.pinned_scriptures,
        detections: payload.detections,
    };

    let manifest_path = session_dir.join(SESSION_MANIFEST_FILE);
    let tmp_path = session_dir.join("session.json.tmp");
    let serialized = serde_json::to_string_pretty(&data)
        .map_err(|e| format!("Failed to serialize session manifest: {e}"))?;
    fs::write(&tmp_path, serialized)
        .map_err(|e| format!("Failed to write session manifest temp file: {e}"))?;
    fs::rename(&tmp_path, &manifest_path)
        .map_err(|e| format!("Failed to finalize session manifest: {e}"))?;

    Ok(SessionSummary {
        id: data.id,
        name: data.name,
        date_label: data.date_label,
        folder_name: data.folder_name,
        folder_path: data.folder_path,
        created_at: data.created_at,
        updated_at: data.updated_at,
        media_count: data.media_items.len(),
        pinned_count: data.pinned_scriptures.len(),
        detections_count: data.detections.len(),
        active_translation_id: data.active_translation_id,
        world_mode_enabled: data.world_mode_enabled,
        world_pack_id: data.world_pack_id,
        world_language: data.world_language,
        world_country: data.world_country,
    })
}

fn list_sessions_in_root(root: &Path) -> Result<Vec<SessionSummary>, String> {
    fs::create_dir_all(root)
        .map_err(|e| format!("Failed to ensure sessions directory: {e}"))?;

    let mut summaries = Vec::new();
    let entries = fs::read_dir(root)
        .map_err(|e| format!("Failed to read sessions directory '{}': {e}", root.display()))?;

    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_dir() {
            continue;
        }
        let manifest_path = path.join(SESSION_MANIFEST_FILE);
        if !manifest_path.is_file() {
            continue;
        }
        let Ok(raw) = fs::read_to_string(&manifest_path) else {
            continue;
        };
        let Ok(data) = serde_json::from_str::<SavedSessionData>(&raw) else {
            continue;
        };

        let folder_name = path
            .file_name()
            .and_then(|n| n.to_str())
            .unwrap_or(&data.folder_name)
            .to_string();

        summaries.push(SessionSummary {
            id: data.id,
            name: data.name,
            date_label: data.date_label,
            folder_name,
            folder_path: path.to_string_lossy().to_string(),
            created_at: data.created_at,
            updated_at: data.updated_at,
            media_count: data.media_items.len(),
            pinned_count: data.pinned_scriptures.len(),
            detections_count: data.detections.len(),
            active_translation_id: data.active_translation_id,
            world_mode_enabled: data.world_mode_enabled,
            world_pack_id: data.world_pack_id,
            world_language: data.world_language,
            world_country: data.world_country,
        });
    }

    summaries.sort_by(|a, b| {
        b.updated_at
            .cmp(&a.updated_at)
            .then_with(|| b.folder_name.cmp(&a.folder_name))
    });
    Ok(summaries)
}

fn load_session_in_root(root: &Path, folder_name: &str) -> Result<SavedSessionData, String> {
    validate_folder_name(folder_name)?;
    let session_dir = root.join(folder_name);
    let manifest_path = session_dir.join(SESSION_MANIFEST_FILE);
    if !manifest_path.is_file() {
        return Err(format!("Session '{folder_name}' was not found."));
    }

    let raw = fs::read_to_string(&manifest_path)
        .map_err(|e| format!("Failed to read session manifest: {e}"))?;
    let mut data: SavedSessionData = serde_json::from_str(&raw)
        .map_err(|e| format!("Failed to parse session manifest: {e}"))?;

    data.folder_name = folder_name.to_string();
    data.folder_path = session_dir.to_string_lossy().to_string();

    // Re-resolve media paths relative to this session's `media/` folder if moved or restored
    let media_dir = session_dir.join(SESSION_MEDIA_DIR);
    for item in &mut data.media_items {
        if let Some(rel) = &item.relative_media_file {
            let candidate = media_dir.join(rel);
            if candidate.is_file() {
                item.path = candidate.to_string_lossy().to_string();
            }
        }
    }

    Ok(data)
}

fn delete_session_in_root(root: &Path, folder_name: &str) -> Result<(), String> {
    validate_folder_name(folder_name)?;
    let session_dir = root.join(folder_name);
    if !session_dir.is_dir() {
        return Ok(());
    }
    fs::remove_dir_all(&session_dir)
        .map_err(|e| format!("Failed to remove session folder '{folder_name}': {e}"))?;
    Ok(())
}

#[tauri::command]
pub fn ensure_sessions_dir(app: tauri::AppHandle) -> Result<String, String> {
    let root = resolve_sessions_root(&app)?;
    Ok(root.to_string_lossy().to_string())
}

#[tauri::command]
pub fn list_sessions(app: tauri::AppHandle) -> Result<Vec<SessionSummary>, String> {
    let root = resolve_sessions_root(&app)?;
    list_sessions_in_root(&root)
}

#[tauri::command]
pub fn save_session(
    app: tauri::AppHandle,
    payload: SaveSessionPayload,
) -> Result<SessionSummary, String> {
    let root = resolve_sessions_root(&app)?;
    save_session_in_root(&root, payload)
}

#[tauri::command]
pub fn load_session(
    app: tauri::AppHandle,
    folder_name: String,
) -> Result<SavedSessionData, String> {
    let root = resolve_sessions_root(&app)?;
    load_session_in_root(&root, &folder_name)
}

#[tauri::command]
pub fn delete_session(app: tauri::AppHandle, folder_name: String) -> Result<(), String> {
    let root = resolve_sessions_root(&app)?;
    delete_session_in_root(&root, &folder_name)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_test_root(tag: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "lifestone-sessions-test-{tag}-{}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[test]
    fn rejects_path_traversal_folder_names() {
        assert!(validate_folder_name("../escape").is_err());
        assert!(validate_folder_name("a/b").is_err());
        assert!(validate_folder_name(r"a\b").is_err());
        assert!(validate_folder_name("").is_err());
        assert!(validate_folder_name("2026-11-21_09-00_Sunday-Service").is_ok());
    }

    #[test]
    fn save_list_and_load_roundtrip_copies_media_bucket_only() {
        let root = temp_test_root("roundtrip");
        let src_dir = root.join("_src_files");
        fs::create_dir_all(&src_dir).unwrap();
        let src_img = src_dir.join("welcome-banner.png");
        fs::write(&src_img, b"FAKE_PNG_DATA").unwrap();

        let sessions_root = root.join(SESSIONS_ROOT_DIR_NAME);

        let summary = save_session_in_root(
            &sessions_root,
            SaveSessionPayload {
                id: Some("sess-1".into()),
                name: "Sunday Morning Worship".into(),
                date_label: "2026-11-21".into(),
                time_label: "09-30".into(),
                existing_folder_name: None,
                created_at: Some(1_795_240_000_000),
                updated_at: 1_795_240_000_000,
                active_translation_id: Some(11),
                world_mode_enabled: false,
                world_pack_id: None,
                world_language: None,
                world_country: None,
                media_items: vec![SessionMediaItem {
                    id: "m1".into(),
                    media_type: "image".into(),
                    path: src_img.to_string_lossy().to_string(),
                    name: "welcome-banner.png".into(),
                    created_at: 1_795_240_000_000,
                    playback_mode: Some("loop".into()),
                    is_muted: Some(true),
                    relative_media_file: None,
                }],
                pinned_scriptures: vec![serde_json::json!({
                    "id": "q1",
                    "reference": "Juan 3:16"
                })],
                detections: vec![serde_json::json!({
                    "verse_ref": "Genesis 1:1",
                    "confidence": 0.99
                })],
            },
        )
        .expect("save should succeed");

        assert_eq!(summary.folder_name, "2026-11-21_09-30_Sunday-Morning-Worship");
        assert_eq!(summary.media_count, 1);
        assert_eq!(summary.pinned_count, 1);
        assert_eq!(summary.detections_count, 1);

        // Delete original source image to verify session is self-contained inside Desktop folder
        fs::remove_file(&src_img).unwrap();

        let listed = list_sessions_in_root(&sessions_root).unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].folder_name, summary.folder_name);

        let loaded = load_session_in_root(&sessions_root, &summary.folder_name).unwrap();
        assert_eq!(loaded.media_items.len(), 1);
        assert!(Path::new(&loaded.media_items[0].path).is_file());
        assert_eq!(
            fs::read(&loaded.media_items[0].path).unwrap(),
            b"FAKE_PNG_DATA"
        );
        assert_eq!(loaded.pinned_scriptures.len(), 1);
        assert_eq!(loaded.detections.len(), 1);
        assert_eq!(loaded.active_translation_id, Some(11));

        let _ = fs::remove_dir_all(&root);
    }
}
