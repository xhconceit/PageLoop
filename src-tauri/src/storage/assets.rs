use rusqlite::{Connection, TransactionBehavior};
use sha2::{Digest, Sha256};

use super::{
    Disk, SCHEMA_VERSION, database_error,
    disk::{Added, Asset},
    migration, source,
};

#[derive(PartialEq, Eq)]
pub(super) enum Reference {
    Existing,
    Verify,
    NewQuiz,
}

pub(super) fn valid_digest(digest: &str) -> bool {
    digest.len() == 64
        && digest
            .bytes()
            .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
}

pub(super) fn hash(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

pub(super) fn registered(tx: &Connection, digest: &str) -> Result<bool, String> {
    if !valid_digest(digest) {
        return Err("资料摘要无效，请检查本地资料库。".into());
    }
    tx.query_row(
        "SELECT EXISTS(SELECT 1 FROM library_assets WHERE digest=?1)",
        [digest],
        |row| row.get(0),
    )
    .map_err(database_error)
}

pub(super) struct Files<'a> {
    disk: &'a Disk,
    pub(super) generation: Option<String>,
    published: Vec<Asset>,
    reused: Vec<Asset>,
    retired: Vec<Asset>,
}

impl<'a> Files<'a> {
    pub(super) fn new(disk: &'a Disk, tx: &Connection) -> Result<Self, String> {
        // 首次建库和旧库升级尚未分配代号，其余写入必须在取得写锁后固定代号。
        let generation = match migration::version(tx)? {
            0 | 1 => None,
            SCHEMA_VERSION => Some(super::generation(tx)?),
            _ => return Err("资料库版本不兼容，请使用匹配版本的 PageLoop。".into()),
        };
        Ok(Self {
            disk,
            generation,
            published: Vec::new(),
            reused: Vec::new(),
            retired: Vec::new(),
        })
    }

    pub(super) fn require(
        &mut self,
        tx: &Connection,
        digest: &str,
        reference: Reference,
    ) -> Result<(), String> {
        if !registered(tx, digest)? {
            return Err("资料引用了尚未保存的文件，请重新导入。".into());
        }
        let mut asset = self.disk.asset(digest)?;
        if reference == Reference::NewQuiz {
            // 复用已有摘要时也必须核对题库原文，不能把另一份教材当作题库。
            let data = asset.read_limited(source::MAX_OBJECT_BYTES)?;
            source::check_quiz(&data).map_err(|error| error.to_string())?;
        }
        if reference != Reference::Existing {
            self.reused.push(asset);
        }
        Ok(())
    }

    pub(super) fn before_commit(&self) -> Result<(), String> {
        // 只对新引用和重放的原件流式验摘要，纯进度更新不重复读取教材。
        for asset in self.published.iter().chain(&self.reused) {
            self.disk.verify(asset)?;
        }
        Ok(())
    }

    pub(super) fn add(&mut self, tx: &Connection, digest: &str, data: &[u8]) -> Result<(), String> {
        match self.disk.add(digest, data)? {
            Added::Published(asset) => self.published.push(asset),
            Added::Existing(asset) => self.reused.push(asset),
        }
        tx.execute(
            "INSERT INTO library_assets(digest) VALUES (?1) ON CONFLICT(digest) DO NOTHING",
            [digest],
        )
        .map_err(database_error)?;
        Ok(())
    }

    pub(super) fn retire_unused(&mut self, tx: &Connection) -> Result<(), String> {
        let mut stmt = tx.prepare(
            "SELECT digest FROM library_assets
             WHERE NOT EXISTS(SELECT 1 FROM library_entries WHERE book_digest=digest OR quiz_digest=digest)"
        ).map_err(database_error)?;
        let digests: Vec<String> = stmt
            .query_map([], |row| row.get(0))
            .map_err(database_error)?
            .collect::<rusqlite::Result<_>>()
            .map_err(database_error)?;
        let mut delete = tx
            .prepare("DELETE FROM library_assets WHERE digest=?1")
            .map_err(database_error)?;
        for digest in &digests {
            // 事务交接期间即使原名被换成相同内容的另一个文件，也不再视为本次操作的副本。
            match self.disk.asset(digest) {
                Ok(asset) => self.retired.push(asset),
                Err(_) => log::warn!("未能确认待清理原件的身份，已跳过该副本"),
            }
            if delete.execute([digest]).map_err(database_error)? != 1 {
                return Err("无法移除失效的原件登记，请检查资料库后重试。".into());
            }
        }
        Ok(())
    }

    // 清理与修改互斥。提交成功后即使清理失败，也绝不能谎报保存失败并重放业务操作。
    pub(super) fn cleanup(self, conn: &mut Connection, committed: bool) {
        let candidates = if committed {
            self.retired
        } else {
            self.published
        };
        if candidates.is_empty() {
            return;
        }
        let Ok(tx) = conn.transaction_with_behavior(TransactionBehavior::Immediate) else {
            log::warn!("无法锁定资料库，已跳过本次副本清理");
            return;
        };
        // 第一次迁移失败会连同新建的引用表一起回滚。其他版本变化都不能推断为无引用。
        let migration_rolled_back = match migration::version(&tx) {
            Ok(SCHEMA_VERSION) => {
                if !matches!(super::generation(&tx), Ok(id) if Some(&id) == self.generation.as_ref())
                {
                    log::warn!("资料库代号已变化，已跳过本次副本清理");
                    return;
                }
                false
            }
            Ok(0) if !committed && self.generation.is_none() => {
                let Ok(true) = tx.query_row(
                    "SELECT NOT EXISTS(SELECT 1 FROM sqlite_schema WHERE name IN ('library_assets','library_entries'))",
                    [], |row| row.get::<_, bool>(0)
                ) else {
                    log::warn!("无法确认迁移回滚状态，已跳过副本清理");
                    return;
                };
                true
            }
            _ => {
                log::warn!("无法核对资料库版本，已跳过副本清理");
                return;
            }
        };
        for asset in candidates {
            if super::check_database(&tx, self.disk).is_err() {
                log::warn!("无法确认当前数据库文件，已跳过副本清理");
                return;
            }
            if !migration_rolled_back {
                match tx.query_row(
                    "SELECT EXISTS(SELECT 1 FROM library_assets WHERE digest=?1)
                         OR EXISTS(SELECT 1 FROM library_entries WHERE book_digest=?1 OR quiz_digest=?1)",
                    [&asset.digest], |row| row.get::<_, bool>(0)
                ) {
                    Ok(true) => continue,
                    Ok(false) => {}
                    Err(_) => {
                        log::warn!("无法核对资料引用，已跳过副本清理");
                        return;
                    }
                }
            }
            if self
                .disk
                .verify(&asset)
                .and_then(|()| self.disk.retire(&asset))
                .is_err()
            {
                log::warn!("未能安全移出无引用副本，请检查原件目录及恢复目录");
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::Storage;
    use std::fs;
    use tempfile::tempdir;

    #[cfg(unix)]
    #[test]
    fn cleanup_cannot_rely_on_a_database_that_was_moved_away() {
        let dir = tempdir().unwrap();
        let storage = Storage::open(dir.path()).unwrap();
        let mut conn = storage.connection().unwrap();
        let mut files = Files::new(&storage.disk, &conn).unwrap();
        let digest = hash(b"book");
        let tx = conn.transaction().unwrap();
        files.add(&tx, &digest, b"book").unwrap();
        files.retire_unused(&tx).unwrap();
        tx.commit().unwrap();
        let db = dir.path().join("pageloop.db");
        fs::rename(&db, dir.path().join("previous.db")).unwrap();
        fs::write(&db, b"replacement").unwrap();
        files.cleanup(&mut conn, true);
        drop(conn);
        assert!(dir.path().join("objects").join(&digest).exists());
        assert!(storage.load_library().is_err());
        assert_eq!(fs::read(db).unwrap(), b"replacement");
    }

    #[test]
    fn a_write_after_publish_must_not_commit_a_reference_to_changed_bytes() {
        let dir = tempdir().unwrap();
        let storage = Storage::open(dir.path()).unwrap();
        let digest = hash(b"book");
        let path = dir.path().join("objects").join(&digest);
        let mut conn = storage.connection().unwrap();
        let result = crate::storage::write_transaction(&mut conn, &storage.disk, |tx, files| {
            files.add(tx, &digest, b"book")?;
            fs::write(&path, b"external").unwrap();
            Ok(())
        });
        assert!(result.is_err(), "发布后被改写的文件取得了回执");
        assert!(!registered(&conn, &digest).unwrap());
        assert_eq!(fs::read(path).unwrap(), b"external");
    }

    #[test]
    fn rollback_does_not_own_an_equal_copy_created_by_another_program() {
        let dir = tempdir().unwrap();
        let storage = Storage::open(dir.path()).unwrap();
        let digest = hash(b"book");
        let path = dir.path().join("objects").join(&digest);
        let mut conn = storage.connection().unwrap();
        let result: Result<(), String> =
            crate::storage::write_transaction(&mut conn, &storage.disk, |tx, files| {
                files.add(tx, &digest, b"book")?;
                fs::rename(&path, dir.path().join("original")).unwrap();
                fs::write(&path, b"book").unwrap();
                Err("模拟回滚".into())
            });
        assert_eq!(result, Err("模拟回滚".into()));
        assert!(path.exists(), "回滚误删了替换物");
        assert!(!registered(&conn, &digest).unwrap());
    }

    #[cfg(unix)]
    #[test]
    fn a_replaced_data_directory_must_not_redirect_reads_or_cleanup() {
        use std::os::unix::fs::symlink;
        let dir = tempdir().unwrap();
        let base = dir.path().join("app");
        let outside = dir.path().join("outside");
        let storage = Storage::open(&base).unwrap();
        let mut conn = storage.connection().unwrap();
        let mut files = Files::new(&storage.disk, &conn).unwrap();
        let digest = hash(b"book");
        let tx = conn.transaction().unwrap();
        files.add(&tx, &digest, b"book").unwrap();
        files.retire_unused(&tx).unwrap();
        tx.commit().unwrap();
        fs::rename(&base, dir.path().join("previous")).unwrap();
        fs::create_dir_all(outside.join("objects")).unwrap();
        let external = outside.join("objects").join(&digest);
        fs::write(&external, b"book").unwrap();
        symlink(&outside, &base).unwrap();
        let result = storage.disk.read(&digest);
        files.cleanup(&mut conn, true);
        assert_eq!(fs::read(external).unwrap(), b"book");
        assert!(result.is_err());
    }

    #[test]
    fn skipped_registry_deletes_do_not_commit_an_unreadable_catalog() {
        let dir = tempdir().unwrap();
        let storage = Storage::open(dir.path()).unwrap();
        let mut conn = storage.connection().unwrap();
        conn.execute_batch(
            "CREATE TEMP TRIGGER skip BEFORE DELETE ON library_assets
             BEGIN SELECT RAISE(IGNORE); END;",
        )
        .unwrap();
        let result = crate::storage::write_transaction(&mut conn, &storage.disk, |tx, files| {
            files.add(tx, &hash(b"book"), b"book")?;
            files.retire_unused(tx)
        });
        assert!(result.is_err());
        drop(conn);
        drop(storage);
        let reopened = Storage::open(dir.path()).unwrap();
        assert!(reopened.load_library().unwrap().materials.is_empty());
        assert_eq!(fs::read_dir(dir.path().join("objects")).unwrap().count(), 0);
    }

    // 在提交和重新取得清理写锁之间模拟另一个连接改变数据库。
    fn cleanup_after_change(update: impl FnOnce(&Connection, &str)) {
        let dir = tempdir().unwrap();
        let storage = Storage::open(dir.path()).unwrap();
        let mut conn = storage.connection().unwrap();
        let mut files = Files::new(&storage.disk, &conn).unwrap();
        let digest = hash(b"book");
        let tx = conn.transaction().unwrap();
        files.add(&tx, &digest, b"book").unwrap();
        files.retire_unused(&tx).unwrap();
        tx.commit().unwrap();
        let other = Connection::open(dir.path().join("pageloop.db")).unwrap();
        update(&other, &digest);
        files.cleanup(&mut conn, true);
        assert_eq!(
            fs::read(dir.path().join("objects").join(digest)).unwrap(),
            b"book"
        );
    }

    #[test]
    fn cleanup_must_stop_if_another_writer_upgraded_the_database() {
        cleanup_after_change(|other, _| {
            other.pragma_update(None, "user_version", 3).unwrap();
        });
    }

    #[test]
    fn cleanup_must_stop_if_the_generation_changed_between_transactions() {
        cleanup_after_change(|other, _| {
            other
                .execute(
                    "UPDATE library_identity SET generation=?1",
                    [crate::storage::new_uuid_v4().unwrap()],
                )
                .unwrap();
        });
    }

    #[test]
    fn cleanup_protects_a_referenced_file_even_when_its_registry_row_is_missing() {
        cleanup_after_change(|other, digest| {
            other.pragma_update(None, "foreign_keys", false).unwrap();
            other
                .execute(
                    "INSERT INTO library_entries(id,material_name,book_name,book_digest,progress)
                 VALUES(1,'教材','book.txt',?1,'{}')",
                    [digest],
                )
                .unwrap();
        });
    }
}
