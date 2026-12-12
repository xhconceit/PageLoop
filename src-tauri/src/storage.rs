
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};
use std::io::Write;

use rusqlite::{Connection, OptionalExtension, params};
use serde::Serialize;

static FILE_SEQ: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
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
    conn: Mutex<Connection>,
}

impl Storage {
    pub fn open(base_dir: PathBuf) -> Result<Self, String> {
        fs::create_dir_all(base_dir.join("files"))
            .map_err(|err| format!("无法创建应用数据目录：{err}"))?;

        let db_path = base_dir.join("pageloop.db");
        let conn = Connection::open(db_path).map_err(|err| format!("无法打开本地数据库：{err}"))?;
        conn.execute_batch(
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
        .map_err(|err| format!("初始化数据库表失败：{err}"))?;

        Ok(Self {
            base_dir,
            conn: Mutex::new(conn),
        })
    }

    pub fn save_book_file(&self, content: &str) -> Result<String, String> {
    // 获取当前时间戳
    let millis = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map_err(|err| format!("无法获取系统时间：{err}"))?
        .as_millis();

    // 获取递增序号
    let seq = FILE_SEQ.fetch_add(1, Ordering::Relaxed);

    // 构造相对路径和完整路径
    let rel_path = format!("files/book-{millis}-{seq}.txt");
    let path = self.base_dir.join(&rel_path);

    // 创建文件，避免覆盖已有教材
    let mut file = fs::File::create_new(&path)
        .map_err(|err| format!("无法创建教材文件：{err}"))?;

    // 写入教材内容，失败时清理残缺文件
    if let Err(err) = file
        .write_all(content.as_bytes())
        .and_then(|_| file.sync_all())
    {
        drop(file);
        let _ = fs::remove_file(&path);
        return Err(format!("无法写入教材文件：{err}"));
    }

    // 返回相对路径
    Ok(rel_path)
}
}
