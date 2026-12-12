use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::{SystemTime, UNIX_EPOCH};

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
        let mut file =
            fs::File::create_new(&path).map_err(|err| format!("无法创建教材文件：{err}"))?;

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

    pub fn save_book(&self, file_name: &str, content: &str) -> Result<(), String> {
        // 保存教材文件
        let rel_path = self.save_book_file(content)?;

        // 执行数据库操作
        let result = (|| -> Result<(), String> {
            // 获取数据库连接
            let mut conn = self
                .conn
                .lock()
                .map_err(|_| "无法获取数据库连接".to_string())?;

            // 开启事务
            let tx = conn
                .transaction()
                .map_err(|err| format!("开启事务失败：{err}"))?;

            // 获取当前时间戳
            let created_at = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_err(|err| format!("无法获取系统时间：{err}"))?
                .as_millis() as i64;

            // 插入教材记录
            tx.execute(
                "INSERT INTO materials (kind, file_name, rel_path, created_at)
             VALUES ('book', ?1, ?2, ?3)",
                params![file_name, rel_path, created_at],
            )
            .map_err(|err| format!("保存教材记录失败：{err}"))?;

            // 获取新教材的 ID
            let book_id = tx.last_insert_rowid();

            // 更新阅读状态
            tx.execute(
                "INSERT INTO reader_session (
                id,
                book_material_id,
                quiz_material_id,
                selected_section_index
            )
            VALUES (1, ?1, NULL, 0)
            ON CONFLICT(id) DO UPDATE SET
                book_material_id = excluded.book_material_id,
                quiz_material_id = NULL,
                selected_section_index = 0",
                params![book_id],
            )
            .map_err(|err| format!("更新阅读状态失败：{err}"))?;

            // 提交事务
            tx.commit().map_err(|err| format!("提交事务失败：{err}"))?;

            Ok(())
        })();

        // 数据库操作失败时，清理已保存的教材文件
        if result.is_err() {
            let _ = fs::remove_file(self.base_dir.join(&rel_path));
        }

        result
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use tempfile::tempdir;

    fn current_book(conn: &Connection) -> (String, String, Option<i64>, i64) {
        conn.query_row(
            "SELECT m.file_name, m.rel_path, s.quiz_material_id, s.selected_section_index
             FROM reader_session s
             JOIN materials m ON m.id = s.book_material_id
             WHERE s.id = 1 AND m.kind = 'book'",
            [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
        )
        .unwrap()
    }

    #[test]
    fn save_book_creates_file_and_session() {
        let dir = tempdir().unwrap();
        let storage = Storage::open(dir.path().to_path_buf()).unwrap();
        let file_name = "路由选择入门.txt";
        let content = "1.1 默认路由\n\n这是教材正文。";

        storage.save_book(file_name, content).unwrap();
        drop(storage);

        // 重新打开数据库，确认阅读状态已提交，且能按记录的路径读回正文。
        let reopened = Storage::open(dir.path().to_path_buf()).unwrap();
        let (name, path, quiz_id, section) = current_book(&reopened.conn.lock().unwrap());
        assert_eq!(name, file_name);
        assert_eq!(fs::read_to_string(dir.path().join(path)).unwrap(), content);
        assert_eq!(quiz_id, None);
        assert_eq!(section, 0);
    }

    #[test]
    fn save_book_switches_book_and_resets_quiz_and_section() {
        let dir = tempdir().unwrap();
        let storage = Storage::open(dir.path().to_path_buf()).unwrap();
        storage.save_book("旧教材.txt", "第一节\n第二节").unwrap();

        // 模拟旧教材已关联题库，用户正在阅读第二节。
        storage
            .conn
            .lock()
            .unwrap()
            .execute_batch(
                "INSERT INTO materials (kind, file_name, rel_path, created_at)
             VALUES ('quiz', '旧题库.json', 'files/quiz.json', 0);
             UPDATE reader_session
             SET quiz_material_id = last_insert_rowid(), selected_section_index = 1
             WHERE id = 1;",
            )
            .unwrap();

        storage.save_book("新教材.txt", "新正文").unwrap();

        let (name, path, quiz_id, section) = current_book(&storage.conn.lock().unwrap());
        assert_eq!(name, "新教材.txt");
        assert_eq!(fs::read_to_string(dir.path().join(path)).unwrap(), "新正文");
        assert_eq!(quiz_id, None);
        assert_eq!(section, 0);
    }

    #[test]
    fn save_book_rolls_back_material_and_removes_file_on_session_failure() {
        let dir = tempdir().unwrap();
        let storage = Storage::open(dir.path().to_path_buf()).unwrap();
        // 让第一条 INSERT 成功，直到写入阅读状态时才触发错误。
        storage
            .conn
            .lock()
            .unwrap()
            .execute_batch(
                "CREATE TEMP TRIGGER reject_session BEFORE INSERT ON reader_session
             BEGIN SELECT RAISE(ABORT, '模拟阅读状态写入失败'); END;",
            )
            .unwrap();

        let err = storage.save_book("教材.txt", "正文").unwrap_err();
        assert!(err.contains("模拟阅读状态写入失败"), "{err}");

        let conn = storage.conn.lock().unwrap();
        let count: i64 = conn
            .query_row("SELECT COUNT(*) FROM materials", [], |row| row.get(0))
            .unwrap();
        assert_eq!(count, 0);
        let mut files = fs::read_dir(dir.path().join("files")).unwrap();
        assert!(files.next().is_none(), "保存失败后仍有残留文件");
    }
}
