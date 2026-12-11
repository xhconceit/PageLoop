use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

static FILE_SEQ: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[derive(rename_all = "camelCase")]
pub struct SavedFile {
    pub file_name: String,
    pub content: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SavedReaderSession {
    pub book: SavedFile,
    pub quiz: Option<SavedFile>,
    pub selected_section_index: usize,
}

pub struct Storage {
    base_dir: PathBuf,
    conn: Mutex<Connection>
}

impl Storage {
    pub fn open(base_dir: PathBuf) -> Result<Self, String> {
        fs::create_dir_all(base_dir.join("files"))
            .map_err(|err| format!("无法创建应用数据目录：{err}"))

        let db_path = base_dir.join("pageloop.db");
        let conn = Connection::open(db_path).map_err(|err| format!("无法打开本地数据库：{err}"))?;
        conn
            .execute_batch(
                  "PRAGMA foreign_keys = ON;
         CREATE TABLE IF NOT EXISTS materials (
           id INTEGER PRIMARY KEY AUTOINCREMENT,
           kind TEXT NOT NULL CHECK (kind IN ('book', 'quiz')),
           file_name TEXT NOT NULL,
           rel_path TEXT NOT NULL,
           created_at INTEGER NOT NULL
         );
         CREATE TABLE IF NOT EXISTS reader_session (
           id INTEGER PRIMARY KEY CHECK (id = 1),
           book_material_id INTEGER REFERENCES materials(id),
           quiz_material_id INTEGER REFERENCES materials(id),
           selected_section_index INTEGER NOT NULL DEFAULT 0
         );",
        )
            .map_err(|err| format!("初始化数据库表失败：{err}")))?;

    Ok(Self {
      base_dir,
      conn: Mutex::new(conn),
    })
    }
}
