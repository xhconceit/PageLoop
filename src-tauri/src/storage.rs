#![forbid(unsafe_code)]

mod assets;
pub(crate) mod backup;
mod disk;
pub(super) mod maintenance;
mod migration;
mod progress;
pub(super) mod publication;
pub(super) mod restore;
mod source;
#[cfg(unix)]
mod unix_files;

#[cfg(test)]
mod legacy;
#[cfg(test)]
mod tests;

use std::collections::{HashMap, HashSet};
use std::fs;
use std::path::Path;
use std::sync::{Mutex, MutexGuard};
use std::time::Duration;

use base64::prelude::{BASE64_STANDARD, Engine};
use rusqlite::{Connection, OpenFlags, TransactionBehavior, params};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

use assets::Reference;
use disk::Disk;
use progress::Progress;

const VERSION: i64 = 1;
const SCHEMA_VERSION: i64 = 2;
const MAX_SAFE_INTEGER: i64 = 9_007_199_254_740_991;
const REVISION_CONFLICT: &str = "CONFLICT";

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct Library {
    version: i64,
    pub(super) generation: String,
    revision: i64,
    next_material_id: i64,
    materials: Vec<StoredMaterial>,
}

impl Library {
    fn referenced_digests(&self) -> impl Iterator<Item = &str> {
        self.materials.iter().flat_map(|item| {
            std::iter::once(&item.book)
                .chain(&item.quiz)
                .map(|file| file.digest.as_str())
        })
    }
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct SaveRequest {
    version: i64,
    // 代号单独在写锁内比对，指纹的字节布局须与既有 v1 回执兼容。
    #[serde(skip_serializing)]
    pub(super) generation: String,
    request_id: String,
    expected_revision: i64,
    next_material_id: i64,
    order: Vec<i64>,
    upserts: Vec<StoredMaterial>,
    removed_ids: Vec<i64>,
    assets: Vec<Upload>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct Upload {
    digest: String,
    base64: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct Source {
    file_name: String,
    digest: String,
}

#[derive(Debug, Deserialize, PartialEq, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
struct StoredMaterial {
    id: i64,
    material_name: String,
    book: Source,
    // 省略字段不能解释为明确清空题库。
    #[serde(deserialize_with = "Option::deserialize")]
    quiz: Option<Source>,
    progress: Progress,
}

// 与前端 String.trim() 的空白字符集保持一致。
fn is_blank(text: &str) -> bool {
    text.chars()
        .all(|ch| ch == '\u{feff}' || (ch.is_whitespace() && ch != '\u{85}'))
}

impl Source {
    fn validate(&self, extensions: &[&str]) -> Result<(), String> {
        let valid_name = self.file_name.rsplit_once('.').is_some_and(|(_, ext)| {
            extensions
                .iter()
                .any(|allowed| ext.eq_ignore_ascii_case(allowed))
        });
        if !valid_name || !assets::valid_digest(&self.digest) {
            return Err("文件扩展名或摘要无效，请检查资料文件。".into());
        }
        Ok(())
    }
}

impl StoredMaterial {
    fn from_row(row: &rusqlite::Row<'_>, next_id: i64) -> Result<Self, String> {
        let quiz = match (
            row.get(4).map_err(database_error)?,
            row.get(5).map_err(database_error)?,
        ) {
            (Some(file_name), Some(digest)) => Some(Source { file_name, digest }),
            (None, None) => None,
            _ => return Err("题库引用不完整，请检查资料库。".into()),
        };
        let progress: String = row.get(6).map_err(database_error)?;
        let item = Self {
            id: row.get(0).map_err(database_error)?,
            material_name: row.get(1).map_err(database_error)?,
            book: Source {
                file_name: row.get(2).map_err(database_error)?,
                digest: row.get(3).map_err(database_error)?,
            },
            quiz,
            progress: serde_json::from_str(&progress)
                .map_err(|_| "学习记录损坏，请检查资料库。")?,
        };
        item.validate(next_id)?;
        Ok(item)
    }

    fn find(tx: &Connection, id: i64, next_id: i64) -> Result<Self, String> {
        let mut find = tx
            .prepare_cached(
                "SELECT id,material_name,book_name,book_digest,quiz_name,quiz_digest,progress
             FROM library_entries WHERE id=?1",
            )
            .map_err(database_error)?;
        let mut rows = find.query([id]).map_err(database_error)?;
        let row = rows
            .next()
            .map_err(database_error)?
            .ok_or("资料记录丢失，请检查资料库。")?;
        Self::from_row(row, next_id)
    }

    fn validate(&self, next_id: i64) -> Result<(), String> {
        if !(1..next_id).contains(&self.id) || is_blank(&self.material_name) {
            return Err("资料编号或名称无效，请检查资料库。".into());
        }
        self.book.validate(&["txt", "pdf", "epub", "docx"])?;
        if let Some(quiz) = &self.quiz {
            quiz.validate(&["json"])?;
        }
        if self.progress.has_areas() {
            self.book.validate(&["pdf"])?;
        }
        self.progress.validate(self.quiz.is_some())
    }

    fn save(&self, tx: &Connection) -> Result<(), String> {
        let progress =
            serde_json::to_string(&self.progress).map_err(|_| "无法编码学习记录，请检查输入。")?;
        let count = tx.execute(
            "INSERT INTO library_entries(id, material_name, book_name, book_digest, quiz_name, quiz_digest, progress)
             VALUES (?1,?2,?3,?4,?5,?6,?7)
             ON CONFLICT(id) DO UPDATE SET
                material_name=excluded.material_name, quiz_name=excluded.quiz_name,
                quiz_digest=excluded.quiz_digest, progress=excluded.progress
             WHERE book_digest=excluded.book_digest AND book_name=excluded.book_name",
            params![self.id, self.material_name, self.book.file_name, self.book.digest,
                    self.quiz.as_ref().map(|q| &q.file_name), self.quiz.as_ref().map(|q| &q.digest),
                    progress],
        ).map_err(database_error)?;
        if count != 1 {
            return Err("资料编号已关联另一份教材，请重新导入。".into());
        }
        Ok(())
    }
}

pub(super) struct Storage {
    disk: Disk,
    conn: Mutex<Connection>,
    // 最后释放，保证 SQLite 连接与原件句柄都在共享锁保护下。
    managed: Option<maintenance::Lease>,
}

fn database_error(error: rusqlite::Error) -> String {
    match error.sqlite_error_code() {
        Some(rusqlite::ErrorCode::DatabaseBusy | rusqlite::ErrorCode::DatabaseLocked) => {
            "资料库正被占用，请稍后重试。".into()
        }
        Some(rusqlite::ErrorCode::DiskFull) => "磁盘空间不足，请释放空间后重试。".into(),
        _ => "无法读写本地资料库，请检查数据库完整性及目录权限后重试。".into(),
    }
}

struct Metadata {
    revision: i64,
    next_id: i64,
    request_id: Option<String>,
    fingerprint: Option<String>,
}

fn valid_request_id(id: &str, revision: i64) -> bool {
    id.strip_prefix(&format!("{revision}:"))
        .is_some_and(valid_uuid_v4)
}

pub(super) fn new_uuid_v4() -> Result<String, String> {
    let mut bytes = [0; 16];
    getrandom::fill(&mut bytes).map_err(|_| "无法生成随机标识，请稍后重试。")?;
    Ok(uuid::Builder::from_random_bytes(bytes)
        .into_uuid()
        .to_string())
}

pub(super) fn valid_uuid_v4(id: &str) -> bool {
    id.len() == 36
        && uuid::Uuid::try_parse(id).is_ok_and(|key| {
            key.get_version_num() == 4 && key.get_variant() == uuid::Variant::RFC4122
        })
}

fn generation(conn: &Connection) -> Result<String, String> {
    let id: String = conn
        .query_row(
            "SELECT generation FROM library_identity WHERE id=1",
            [],
            |row| row.get(0),
        )
        .map_err(database_error)?;
    if !valid_uuid_v4(&id) {
        return Err("资料库代号无效，请检查数据库完整性。".into());
    }
    Ok(id)
}

fn metadata(conn: &Connection) -> Result<Metadata, String> {
    migration::check_version(conn)?;
    // 登记了副本但资料清单丢失时，不能把它当成空库，更不能在下一次保存时清理副本。
    let current = conn
        .query_row(
            "SELECT revision,next_material_id,request_id,fingerprint FROM library_meta
             WHERE id=1 AND next_material_id > COALESCE((SELECT MAX(id) FROM library_entries), 0)
               AND NOT EXISTS (SELECT 1 FROM pragma_foreign_key_check('library_entries'))
               AND NOT EXISTS (SELECT 1 FROM pragma_foreign_key_check('library_order'))
               AND NOT EXISTS (
                   SELECT 1 FROM library_assets a WHERE NOT EXISTS (
                       SELECT 1 FROM library_entries WHERE book_digest=a.digest OR quiz_digest=a.digest
                   )
               )",
            [],
            |row| {
                Ok(Metadata {
                    revision: row.get(0)?,
                    next_id: row.get(1)?,
                    request_id: row.get(2)?,
                    fingerprint: row.get(3)?,
                })
            },
        )
        .map_err(database_error)?;
    if !(0..=MAX_SAFE_INTEGER).contains(&current.revision)
        || !(1..=MAX_SAFE_INTEGER).contains(&current.next_id)
    {
        return Err("资料库版本或下一编号异常，请检查数据库。".into());
    }
    match (&current.request_id, &current.fingerprint) {
        (None, None) if current.revision == 0 => {}
        (Some(id), Some(hash))
            if current.revision > 0
                && valid_request_id(id, current.revision - 1)
                && assets::valid_digest(hash) => {}
        _ => return Err("资料库提交凭据与版本不一致，请检查数据库。".into()),
    }
    Ok(current)
}

// 只让仍对应当前数据库文件的连接提供回执或判定文件无引用。
fn check_database(_conn: &Connection, disk: &Disk) -> Result<(), String> {
    let missing = disk.database_size()?.is_none();
    #[cfg(unix)]
    let changed = {
        let mut moved = -1;
        _conn
            .file_control(
                rusqlite::DEFAULT_NAME,
                rusqlite::FileControl::HasMoved(&mut moved),
            )
            .map_err(database_error)?;
        missing || moved != 0
    };
    #[cfg(windows)]
    let changed = missing;
    if changed {
        return Err("资料库文件已变化，请检查数据库后重新打开应用。".into());
    }
    Ok(())
}

impl Storage {
    pub(super) fn open(base_dir: &Path) -> Result<Self, String> {
        fs::create_dir_all(base_dir).map_err(|_| "无法创建本地资料目录，请检查写入权限。")?;
        let disk = Disk::open(base_dir)?;
        if matches!(disk.database_size()?, None | Some(0)) {
            disk.check_empty()?;
        }
        let mut conn = Connection::open_with_flags(
            disk.database(),
            OpenFlags::default() | OpenFlags::SQLITE_OPEN_NOFOLLOW,
        )
        .map_err(database_error)?;
        conn.busy_timeout(Duration::from_secs(3))
            .map_err(database_error)?;
        conn.execute_batch("PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL;")
            .map_err(database_error)?;
        migration::initialize(&mut conn, &disk)?;
        Ok(Self {
            disk,
            conn: Mutex::new(conn),
            managed: None,
        })
    }

    fn connection(&self) -> Result<MutexGuard<'_, Connection>, String> {
        let conn = self
            .conn
            .lock()
            .map_err(|_| "资料库连接中断，请重启应用。")?;
        check_database(&conn, &self.disk)?;
        if let Some(lease) = &self.managed {
            lease
                .check(&conn)
                .map_err(|_| "活动库记录或文件已变化，请停止编辑并重启检查。")?;
        }
        Ok(conn)
    }

    pub(super) fn load_library(&self) -> Result<Library, String> {
        let mut conn = self.connection()?;
        let tx = conn.transaction().map_err(database_error)?;
        Self::read_library(&tx)
    }

    // 启动和导出各自持有事务，复用同一个清单读取与校验入口。
    fn read_library(tx: &Connection) -> Result<Library, String> {
        let Metadata {
            revision,
            next_id: next_material_id,
            ..
        } = metadata(tx)?;
        let generation = generation(tx)?;
        let mut stmt = tx.prepare(
            "SELECT e.id,e.material_name,e.book_name,e.book_digest,e.quiz_name,e.quiz_digest,e.progress,o.position
             FROM library_entries e LEFT JOIN library_order o ON o.material_id=e.id
             ORDER BY o.position"
        ).map_err(database_error)?;
        let mut rows = stmt.query([]).map_err(database_error)?;
        let mut materials = Vec::new();
        while let Some(row) = rows.next().map_err(database_error)? {
            let position: usize = row.get(7).map_err(database_error)?;
            if position != materials.len() {
                return Err("资料顺序损坏，请检查资料库。".into());
            }
            materials.push(StoredMaterial::from_row(row, next_material_id)?);
        }
        Ok(Library {
            version: VERSION,
            generation,
            revision,
            next_material_id,
            materials,
        })
    }

    pub(super) fn read_asset(
        &self,
        digest: &str,
        expected_generation: &str,
    ) -> Result<String, String> {
        let mut conn = self.connection()?;
        let tx = conn.transaction().map_err(database_error)?;
        migration::check_version(&tx)?;
        if generation(&tx)? != expected_generation {
            return Err(REVISION_CONFLICT.into());
        }
        if !assets::registered(&tx, digest)? {
            return Err("找不到资料原件，请检查本地资料库。".into());
        }
        let bytes = self.disk.read(digest)?;
        // 文件内容已经读完，编码期间不再占用事务和连接锁。
        drop(tx);
        drop(conn);
        Ok(BASE64_STANDARD.encode(bytes))
    }

    pub(super) fn save_library(&self, request: &SaveRequest) -> Result<i64, String> {
        if self.managed.as_ref().is_some_and(|lease| !lease.writable()) {
            return Err("资料库仍在重开核验，请完成初始化后再保存。".into());
        }
        if request.version != VERSION
            || !valid_request_id(&request.request_id, request.expected_revision)
            || !(0..MAX_SAFE_INTEGER).contains(&request.expected_revision)
            || !(1..=MAX_SAFE_INTEGER).contains(&request.next_material_id)
        {
            return Err("保存请求版本、标识或编号无效，请检查应用版本。".into());
        }
        let mut hasher = Sha256::new();
        serde_json::to_writer(&mut hasher, request).map_err(|_| "无法核对保存请求，请重试。")?;
        let fingerprint = format!("{:x}", hasher.finalize());
        let mut conn = self.connection()?;
        write_transaction(&mut conn, &self.disk, |tx, files| {
            // 必须先核对代号。不同代可能恰好有相同版本、回执或摘要。
            if files.generation.as_deref() != Some(request.generation.as_str()) {
                return Err(REVISION_CONFLICT.into());
            }
            let current = metadata(tx)?;
            // 请求标识绑定基准版本。只有最近一笔可以重放，早期请求无法改用新版本。
            if current.request_id.as_ref() == Some(&request.request_id) {
                if current.fingerprint.as_ref() != Some(&fingerprint) {
                    return Err(REVISION_CONFLICT.into());
                }
                request.verify_replay(tx, files, current.next_id)?;
                return Ok(current.revision);
            }
            if request.expected_revision != current.revision {
                return Err(REVISION_CONFLICT.into());
            }
            request.apply(tx, files, current.next_id)?;
            let updated = current.revision + 1;
            let count = tx.execute(
                "UPDATE library_meta SET revision=?1, next_material_id=?2, request_id=?3, fingerprint=?4 WHERE id=1 AND revision=?5",
                params![updated, request.next_material_id, request.request_id, fingerprint, current.revision],
            ).map_err(database_error)?;
            if count != 1 {
                return Err(REVISION_CONFLICT.into());
            }
            // 覆盖数据库触发器等事务内的变化，只给仍属原代的提交签发回执。
            if generation(tx)? != request.generation {
                return Err(REVISION_CONFLICT.into());
            }
            Ok(updated)
        })
    }
}

// 先持有跨连接写锁再核对版本和发布文件。失败后清理也必须重新检查引用，避免误删其他窗口刚复用的文件。
fn write_transaction<T>(
    conn: &mut Connection,
    disk: &Disk,
    apply: impl FnOnce(&Connection, &mut assets::Files) -> Result<T, String>,
) -> Result<T, String> {
    let tx = conn
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .map_err(database_error)?;
    check_database(&tx, disk)?;
    let mut files = assets::Files::new(disk, &tx)?;
    let result = match apply(&tx, &mut files).and_then(|value| {
        files.before_commit()?;
        check_database(&tx, disk)?;
        Ok(value)
    }) {
        Ok(value) => tx.commit().map_err(database_error).map(|()| value),
        Err(error) => {
            drop(tx);
            Err(error)
        }
    };
    files.cleanup(conn, result.is_ok());
    result
}

fn load_order(tx: &Connection) -> Result<Vec<i64>, String> {
    let mut stmt = tx
        .prepare(
            "SELECT e.id, o.position FROM library_entries e
                      LEFT JOIN library_order o ON o.material_id=e.id ORDER BY o.position",
        )
        .map_err(database_error)?;
    let mut rows = stmt.query([]).map_err(database_error)?;
    let mut previous_order = Vec::new();
    while let Some(row) = rows.next().map_err(database_error)? {
        if row.get::<_, usize>(1).map_err(database_error)? != previous_order.len() {
            return Err("资料顺序损坏，请检查资料库。".into());
        }
        previous_order.push(row.get::<_, i64>(0).map_err(database_error)?);
    }
    Ok(previous_order)
}

impl SaveRequest {
    // 回执只证明请求曾提交。重试时核对提交结果，避免库损坏后仍显示保存成功。
    fn verify_replay(
        &self,
        tx: &Connection,
        files: &mut assets::Files,
        next_id: i64,
    ) -> Result<(), String> {
        if self.next_material_id != next_id || self.order != load_order(tx)? {
            return Err("资料清单与保存回执不一致，请检查资料库。".into());
        }
        let mut checked = HashSet::new();
        for item in &self.upserts {
            if StoredMaterial::find(tx, item.id, next_id)? != *item {
                return Err("学习记录与保存回执不一致，请检查资料库。".into());
            }
            for source in std::iter::once(&item.book).chain(&item.quiz) {
                if checked.insert(&source.digest) {
                    files.require(tx, &source.digest, Reference::Verify)?;
                }
            }
        }
        Ok(())
    }

    fn apply(
        &self,
        tx: &Connection,
        files: &mut assets::Files,
        next_id: i64,
    ) -> Result<(), String> {
        let previous_order = load_order(tx)?;
        let mut live: HashSet<_> = previous_order.iter().copied().collect();
        let mut touched = HashSet::new();
        let mut writes = Vec::new();
        let mut references = HashMap::new();
        let mut removed_source = !self.removed_ids.is_empty();
        for &id in &self.removed_ids {
            if !live.remove(&id) || !touched.insert(id) {
                return Err("移除的资料编号重复或不存在。".into());
            }
        }
        for item in &self.upserts {
            item.validate(self.next_material_id)?;
            let is_new = live.insert(item.id);
            if !touched.insert(item.id) || (is_new && item.id < next_id) {
                return Err("资料编号重复或已被移除，请重新打开资料库。".into());
            }
            let prior = if is_new {
                None
            } else {
                Some(StoredMaterial::find(tx, item.id, next_id)?)
            };
            if prior.as_ref() != Some(item) {
                writes.push(item);
            }
            // 同一原件可能还在另一条资料中沿用，只要有新引用就要重新验明摘要。
            let book = references
                .entry(&item.book.digest)
                .or_insert(Reference::Existing);
            if is_new && *book == Reference::Existing {
                *book = Reference::Verify;
            }
            let old_quiz = prior.as_ref().and_then(|p| p.quiz.as_ref());
            removed_source |= old_quiz.is_some() && old_quiz != item.quiz.as_ref();
            if let Some(quiz) = &item.quiz {
                let reference = references
                    .entry(&quiz.digest)
                    .or_insert(Reference::Existing);
                if old_quiz != Some(quiz) {
                    if !source::valid_name(&quiz.file_name) {
                        return Err("题库文件名无效，请重命名后重新导入。".into());
                    }
                    *reference = Reference::NewQuiz;
                }
            }
        }
        if self.next_material_id < next_id
            || self.order.len() != live.len()
            || !self.order.iter().all(|id| live.remove(id))
        {
            return Err("资料顺序缺项、重复或下一编号倒退，请重新打开资料库。".into());
        }
        let reordered = previous_order != self.order;
        if writes.is_empty() && !reordered && self.next_material_id == next_id {
            return Err("保存请求没有变化，请检查应用版本。".into());
        }
        for upload in &self.assets {
            let reference = references
                .remove(&upload.digest)
                .ok_or("原件重复或没有对应的资料。")?;
            let bytes = BASE64_STANDARD
                .decode(&upload.base64)
                .map_err(|_| "原件编码无效，请检查文件。")?;
            if reference == Reference::NewQuiz {
                source::check_quiz(&bytes).map_err(|error| error.to_string())?;
            }
            files.add(tx, &upload.digest, &bytes)?;
        }
        for (digest, reference) in references {
            files.require(tx, digest, reference)?;
        }
        for item in writes {
            item.save(tx)?;
        }
        for id in &self.removed_ids {
            let removed = tx
                .execute("DELETE FROM library_entries WHERE id=?1", [id])
                .map_err(database_error)?;
            if removed != 1 {
                return Err("未能移除指定资料，已取消本次保存，请检查资料库。".into());
            }
        }
        if reordered {
            save_order(tx, &self.order)?;
        }
        if removed_source {
            files.retire_unused(tx)?;
        }
        Ok(())
    }
}

fn save_order(tx: &Connection, order: &[i64]) -> Result<(), String> {
    tx.execute("DELETE FROM library_order", [])
        .map_err(database_error)?;
    let mut insert = tx
        .prepare("INSERT INTO library_order(position, material_id) VALUES (?1, ?2)")
        .map_err(database_error)?;
    for (pos, id) in order.iter().enumerate() {
        if insert.execute(params![pos, id]).map_err(database_error)? != 1 {
            return Err("无法保存完整的资料顺序，请检查资料库。".into());
        }
    }
    Ok(())
}
