//! 原始单书实现仅用于构造升级前的数据库，生产命令不能绕过版本检查读写旧表。
use std::fs;
use std::io::Write;
use std::path::PathBuf;
use std::sync::Mutex;

use rusqlite::{Connection, params};

// 固定旧版文件名中的毫秒时间，序号由每个临时数据库独立分配。
const FIXTURE_TIME: i64 = 1_700_000_000_000;

pub(super) struct LegacyStorage {
    base_dir: PathBuf,
    conn: Mutex<Connection>,
}

impl LegacyStorage {
    pub(super) fn open(base_dir: PathBuf) -> Result<Self, String> {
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

    fn save_book_file(&self, rel_path: &str, content: &str) -> Result<(), String> {
        let path = self.base_dir.join(rel_path);
        let mut file =
            fs::File::create_new(&path).map_err(|err| format!("无法创建教材文件：{err}"))?;

        // 写入教材内容，失败时清理残缺文件
        if let Err(err) = file
            .write_all(content.as_bytes())
            .and_then(|()| file.sync_all())
        {
            drop(file);
            fs::remove_file(&path)
                .map_err(|cleanup| format!("写入教材失败（{err}），清理失败（{cleanup}）"))?;
            return Err(format!("无法写入教材文件：{err}"));
        }

        Ok(())
    }

    pub(super) fn save_book(&self, file_name: &str, content: &str) -> Result<(), String> {
        let mut conn = self.conn.lock().map_err(|_| "无法获取数据库连接")?;
        let tx = conn
            .transaction()
            .map_err(|err| format!("开启事务失败：{err}"))?;
        let seq: i64 = tx
            .query_row(
                "SELECT COALESCE((SELECT seq FROM sqlite_sequence WHERE name='materials'),0) + 1",
                [],
                |row| row.get(0),
            )
            .map_err(|err| format!("获取教材编号失败：{err}"))?;
        let rel_path = format!("files/book-{FIXTURE_TIME}-{seq}.txt");
        self.save_book_file(&rel_path, content)?;

        let result = (|| -> Result<(), String> {
            // 插入教材记录
            tx.execute(
                "INSERT INTO materials (kind, file_name, rel_path, created_at)
             VALUES ('book', ?1, ?2, ?3)",
                params![file_name, rel_path, FIXTURE_TIME],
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
        if let Err(err) = &result {
            fs::remove_file(self.base_dir.join(&rel_path))
                .map_err(|cleanup| format!("{err}，清理失败（{cleanup}）"))?;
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
    fn isolated_legacy_databases_produce_the_same_fixture_without_wall_clock_state() {
        let fixture = || {
            let dir = tempdir().unwrap();
            let storage = LegacyStorage::open(dir.path().to_owned()).unwrap();
            storage.save_book("教材.txt", "正文").unwrap();
            storage
                .conn
                .lock()
                .unwrap()
                .query_row("SELECT rel_path,created_at FROM materials", [], |row| {
                    Ok((row.get::<_, String>(0)?, row.get::<_, i64>(1)?))
                })
                .unwrap()
        };
        assert_eq!(fixture(), fixture());
    }

    #[test]
    fn save_book_creates_file_and_session() {
        let dir = tempdir().unwrap();
        let storage = LegacyStorage::open(dir.path().to_path_buf()).unwrap();
        let file_name = "路由选择入门.txt";
        let content = "1.1 默认路由\n\n这是教材正文。";

        storage.save_book(file_name, content).unwrap();
        drop(storage);

        // 重新打开数据库，确认阅读状态已提交，且能按记录的路径读回正文。
        let reopened = LegacyStorage::open(dir.path().to_path_buf()).unwrap();
        let (name, path, quiz_id, section) = current_book(&reopened.conn.lock().unwrap());
        assert_eq!(name, file_name);
        assert_eq!(fs::read_to_string(dir.path().join(path)).unwrap(), content);
        assert_eq!(quiz_id, None);
        assert_eq!(section, 0);
    }

    #[test]
    fn save_book_switches_book_and_resets_quiz_and_section() {
        let dir = tempdir().unwrap();
        let storage = LegacyStorage::open(dir.path().to_path_buf()).unwrap();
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
        let storage = LegacyStorage::open(dir.path().to_path_buf()).unwrap();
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
