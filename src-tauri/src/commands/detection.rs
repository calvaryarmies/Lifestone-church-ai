#![expect(clippy::needless_pass_by_value, reason = "Tauri command extractors require pass-by-value")]

use std::collections::HashSet;
use std::sync::Mutex;

use serde::Serialize;
use tauri::State;

use lifestone_detection::{DetectionPipeline, MergedDetection, ReadingMode};

use crate::state::AppState;

/// Confidence assigned to the best FTS5 BM25 match (rank 0) in context search.
pub(crate) const FTS5_RANK0_CONFIDENCE: f64 = 0.75;

/// Confidence decrease per FTS5 rank position.
pub(crate) const FTS5_CONFIDENCE_DECAY: f64 = 0.04;

/// FTS5 results below this confidence are not included.
pub(crate) const FTS5_MIN_CONFIDENCE: f64 = 0.50;

/// Serializable detection result for the frontend
#[derive(Clone, Serialize)]
pub struct DetectionResult {
    pub verse_ref: String,
    pub verse_text: String,
    pub book_name: String,
    pub book_number: i32,
    pub chapter: i32,
    pub verse: i32,
    pub confidence: f64,
    pub source: String,
    pub auto_queued: bool,
    pub transcript_snippet: String,
    /// True when detected from a chapter-only reference (verse defaults to 1, may be refined).
    pub is_chapter_only: bool,
}

fn source_to_string(source: &lifestone_detection::DetectionSource) -> String {
    match source {
        lifestone_detection::DetectionSource::DirectReference => "direct".to_string(),
        lifestone_detection::DetectionSource::Semantic { .. } => "semantic".to_string(),
    }
}

/// Resolve a detection to a full verse result using the database.
///
/// Resolution order:
/// 1. By `verse_id` (semantic detections with DB primary key)
/// 2. By `book_number/chapter/verse_start` with active translation (direct + FTS5 detections)
/// 3. Fallback to unresolved VerseRef fields (no DB available)
pub fn to_result(state: &AppState, merged: &MergedDetection) -> DetectionResult {
    let vr = &merged.detection.verse_ref;
    let vid = merged.detection.verse_id;

    let resolved = state.resolve_verse_in_active_mode(
        vr.book_number,
        vr.chapter,
        vr.verse_start,
        vid,
    );

    let (reference, verse_text, book_name, book_number, chapter, verse) = match resolved {
        Some(v) => {
            let r = format!("{} {}:{}", v.book_name, v.chapter, v.verse);
            (r, v.text, v.book_name, v.book_number, v.chapter, v.verse)
        }
        None => {
            let r = format!("{} {}:{}", vr.book_name, vr.chapter, vr.verse_start);
            (r, String::new(), vr.book_name.clone(), vr.book_number, vr.chapter, vr.verse_start)
        }
    };

    DetectionResult {
        verse_ref: reference,
        verse_text,
        book_name,
        book_number,
        chapter,
        verse,
        confidence: merged.detection.confidence,
        source: source_to_string(&merged.detection.source),
        auto_queued: merged.auto_queued,
        transcript_snippet: merged.detection.transcript_snippet.clone(),
        is_chapter_only: merged.detection.is_chapter_only,
    }
}

/// Run the detection pipeline on a piece of transcript text
#[tauri::command]
pub fn detect_verses(
    state: State<'_, Mutex<AppState>>,
    pipeline_state: State<'_, Mutex<DetectionPipeline>>,
    text: String,
) -> Result<Vec<DetectionResult>, String> {
    let merged = {
        let mut pipeline = pipeline_state.lock().map_err(|e| e.to_string())?;
        pipeline.process(&text)
    };
    let app_state = state.lock().map_err(|e| e.to_string())?;
    let results: Vec<DetectionResult> = merged.iter().map(|m| to_result(&app_state, m)).collect();
    Ok(results)
}

/// Check if semantic search is available
#[tauri::command]
pub fn detection_status(
    pipeline_state: State<'_, Mutex<DetectionPipeline>>,
) -> Result<DetectionStatusResult, String> {
    let pipeline = pipeline_state.lock().map_err(|e| e.to_string())?;
    Ok(DetectionStatusResult {
        has_direct: true,
        has_semantic: pipeline.has_semantic(),
        paraphrase_enabled: pipeline.use_synonyms(),
    })
}

/// Toggle paraphrase detection (synonym expansion) on/off
#[tauri::command]
pub fn toggle_paraphrase_detection(
    pipeline_state: State<'_, Mutex<DetectionPipeline>>,
    enabled: bool,
) -> Result<bool, String> {
    let mut pipeline = pipeline_state.lock().map_err(|e| e.to_string())?;
    pipeline.set_use_synonyms(enabled);
    log::info!("[DET] Paraphrase detection (synonyms) set to: {enabled}");
    Ok(enabled)
}

#[derive(Serialize)]
pub struct DetectionStatusResult {
    pub has_direct: bool,
    pub has_semantic: bool,
    pub paraphrase_enabled: bool,
}

#[derive(Serialize)]
pub struct SemanticSearchResult {
    pub verse_ref: String,
    pub verse_text: String,
    pub book_name: String,
    pub book_number: i32,
    pub chapter: i32,
    pub verse: i32,
    pub similarity: f64,
}

#[tauri::command]
pub fn semantic_search(
    state: State<'_, Mutex<AppState>>,
    pipeline_state: State<'_, Mutex<DetectionPipeline>>,
    query: String,
    limit: Option<usize>,
) -> Result<Vec<SemanticSearchResult>, String> {
    let k = limit.unwrap_or(10);

    // Lock pipeline for vector search (may be slow if ONNX runs)
    let vector_results = {
        let mut pipeline = pipeline_state.lock().map_err(|e| e.to_string())?;
        if !pipeline.has_semantic() {
            return Err("Semantic search not available — model or embeddings not loaded".into());
        }
        pipeline.semantic_search(&query, k)
    }; // Pipeline lock dropped

    // Lock AppState for DB lookups only (fast)
    let app_state = state.lock().map_err(|e| e.to_string())?;

    let mut results: Vec<SemanticSearchResult> = vector_results
        .into_iter()
        .filter_map(|(verse_id, similarity)| {
            if let Some(ref db) = app_state.bible_db {
                if let Ok(Some(base_v)) = db.get_verse_by_id(verse_id) {
                    let v = if app_state.is_world_mode() {
                        app_state.resolve_verse_in_active_mode(
                            base_v.book_number,
                            base_v.chapter,
                            base_v.verse,
                            None,
                        )?
                    } else {
                        base_v
                    };
                    return Some(SemanticSearchResult {
                        verse_ref: format!("{} {}:{}", v.book_name, v.chapter, v.verse),
                        verse_text: v.text,
                        book_name: v.book_name,
                        book_number: v.book_number,
                        chapter: v.chapter,
                        verse: v.verse,
                        similarity,
                    });
                }
            }
            None
        })
        .collect();

    // FTS5 BM25 across all English translations — resolve to active translation
    if let Some(ref db) = app_state.bible_db {
        let fts_results = db.search_verses_bm25(&query, k).unwrap_or_default();
        let seen: HashSet<(i32, i32, i32)> = results
            .iter()
            .map(|r| (r.book_number, r.chapter, r.verse))
            .collect();

        for (rank, fts) in fts_results.iter().enumerate() {
            if !seen.contains(&(fts.book_number, fts.chapter, fts.verse)) {
                #[expect(clippy::cast_precision_loss, reason = "rank is small")]
                let similarity = FTS5_RANK0_CONFIDENCE - (rank as f64 * FTS5_CONFIDENCE_DECAY);
                if similarity < FTS5_MIN_CONFIDENCE {
                    break;
                }
                // Resolve to active translation text (supports both Default Lifestone & World Mode packs)
                if let Some(v) = app_state.resolve_verse_in_active_mode(
                    fts.book_number,
                    fts.chapter,
                    fts.verse,
                    None,
                ) {
                    results.push(SemanticSearchResult {
                        verse_ref: format!("{} {}:{}", v.book_name, v.chapter, v.verse),
                        verse_text: v.text,
                        book_name: v.book_name,
                        book_number: v.book_number,
                        chapter: v.chapter,
                        verse: v.verse,
                        similarity,
                    });
                }
            }
        }
    }

    // Ensure highest similarity is always first
    results.sort_by(|a, b| b.similarity.partial_cmp(&a.similarity).unwrap_or(std::cmp::Ordering::Equal));

    Ok(results)
}

/// Get reading mode status
#[tauri::command]
pub fn reading_mode_status(
    state: State<'_, Mutex<ReadingMode>>,
) -> Result<ReadingModeStatus, String> {
    let rm = state.lock().map_err(|e| e.to_string())?;
    Ok(ReadingModeStatus {
        active: rm.is_active(),
        current_verse: rm.current_verse(),
    })
}

#[derive(Serialize)]
pub struct ReadingModeStatus {
    pub active: bool,
    pub current_verse: Option<i32>,
}

/// Stop reading mode
#[tauri::command]
pub fn stop_reading_mode(
    state: State<'_, Mutex<ReadingMode>>,
) -> Result<(), String> {
    let mut rm = state.lock().map_err(|e| e.to_string())?;
    rm.deactivate();
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use lifestone_bible::{BibleDb, WorldPackDb};
    use lifestone_detection::{Detection, DetectionSource, VerseRef};
    use std::path::Path;

    #[test]
    fn english_spoken_reference_maps_to_world_pack_or_kjv_cleanly() {
        let mut state = AppState::new();
        let repo_root = Path::new(env!("CARGO_MANIFEST_DIR")).parent().unwrap();
        state.bible_db = Some(BibleDb::open(&repo_root.join("data/lifestone.db")).unwrap());

        let yor_path = repo_root.join("world-catalog/packs/yor-open.sqlite");
        if yor_path.is_file() {
            let yor = WorldPackDb::open_validated(&yor_path).unwrap();
            let yor_id = yor.manifest.id.clone();
            state.insert_world_pack(yor);
            state.active_world_pack_id = Some(yor_id);
        }

        let merged = MergedDetection {
            detection: Detection {
                verse_ref: VerseRef {
                    book_number: 43,
                    book_name: "John".to_string(),
                    chapter: 3,
                    verse_start: 16,
                    verse_end: None,
                },
                verse_id: Some(26137), // Semantic KJV verse_id should be ignored in World Mode
                confidence: 0.96,
                source: DetectionSource::DirectReference,
                transcript_snippet: "open to John 3:16".to_string(),
                detected_at: 1_000,
                is_chapter_only: false,
            },
            auto_queued: true,
        };

        // Default Mode resolves KJV
        let default_res = to_result(&state, &merged);
        assert_eq!(default_res.book_number, 43);
        assert!(!default_res.verse_text.is_empty());

        if state.active_world_pack_id.is_some() {
            state.world_mode_enabled = true;
            let world_res = to_result(&state, &merged);
            assert_eq!(world_res.book_name, "Johanu");
            assert_eq!(world_res.verse_ref, "Johanu 3:16");
            assert!(world_res.verse_text.contains("Ọlọ́run"));
        }
    }
}
