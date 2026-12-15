//! 原件全部同步后才在独立连接中建库。候选目录、文件句柄与封存摘要由调用方持有。
use std::collections::{BTreeSet, HashSet};
use std::fs::File;
use std::io::{Seek, Write};
use std::path::Path;

use rusqlite::{Connection, MAIN_DB, OpenFlags};

use super::Error;
use crate::storage::{
    Library, MAX_SAFE_INTEGER, Storage, VERSION, assets::hash, migration, save_order, valid_uuid_v4,
};

const PAGE_BYTES: u64 = 4096;
const MAX_PAGES: u64 = 8192;
pub(super) const MAX_DATABASE_BYTES: u64 = PAGE_BYTES * MAX_PAGES;

pub(super) fn configure(conn: &Connection) -> Result<(), Error> {
    conn.execute_batch(
        "PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL;
         PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY;",
    )?;
    if !conn.pragma_query_one::<bool>(None, "foreign_keys")?
        || conn.pragma_query_one::<i64>(None, "synchronous")? != 2
    {
        return Err(Error::Io);
    }
    Ok(())
}

fn references(source: &Library) -> BTreeSet<&str> {
    source.referenced_digests().collect()
}

// 备份中的编号上界先独立生效，不能用较大的目标编号修复非法资料。
pub(super) fn check_plan(source: &Library, generation: &str, next_id: i64) -> Result<(), Error> {
    if source.version != VERSION
        || !valid_uuid_v4(generation)
        || generation.eq_ignore_ascii_case(&source.generation)
        || !(1..=MAX_SAFE_INTEGER).contains(&source.next_material_id)
        || !(source.next_material_id..=MAX_SAFE_INTEGER).contains(&next_id)
    {
        return Err(Error::Invalid);
    }
    Ok(())
}

fn validate(source: &Library, generation: &str, next_id: i64) -> Result<(), Error> {
    check_plan(source, generation, next_id)?;
    let mut ids = HashSet::new();
    for item in &source.materials {
        if !ids.insert(item.id) {
            return Err(Error::Invalid);
        }
        item.validate(source.next_material_id)
            .map_err(|_| Error::Invalid)?;
    }
    Ok(())
}

fn populate(
    conn: &mut Connection,
    source: &Library,
    generation: &str,
    next_id: i64,
) -> Result<(), Error> {
    let tx = conn.transaction()?;
    tx.execute_batch(include_str!("../library.sql"))?;
    migration::initialize_v2(&tx, generation)?;
    {
        let mut insert = tx.prepare("INSERT INTO library_assets(digest) VALUES (?1)")?;
        for digest in references(source) {
            insert.execute([digest])?;
        }
    }
    let mut order = Vec::with_capacity(source.materials.len());
    for item in &source.materials {
        item.save(&tx).map_err(|_| Error::Invalid)?;
        order.push(item.id);
    }
    save_order(&tx, &order).map_err(|_| Error::Invalid)?;
    if tx.execute(
        "UPDATE library_meta SET next_material_id=?1 WHERE id=1",
        [next_id],
    )? != 1
    {
        return Err(Error::Invalid);
    }
    tx.commit()?;
    Ok(())
}

fn check_size(bytes: u64) -> Result<(), Error> {
    match bytes {
        0 => Err(Error::Invalid),
        1..=MAX_DATABASE_BYTES => Ok(()),
        _ => Err(Error::Limit),
    }
}

pub(super) fn create(
    file: &mut File,
    source: &Library,
    generation: &str,
    next_id: i64,
) -> Result<String, Error> {
    validate(source, generation, next_id)?;
    let mut conn = Connection::open_in_memory()?;
    configure(&conn)?;
    conn.pragma_update(None, "page_size", PAGE_BYTES)?;
    conn.pragma_update(None, "max_page_count", MAX_PAGES)?;
    if conn.pragma_query_one::<u64>(None, "page_size")? != PAGE_BYTES
        || conn.pragma_query_one::<u64>(None, "max_page_count")? != MAX_PAGES
    {
        return Err(Error::Limit);
    }
    populate(&mut conn, source, generation, next_id)?;
    write_image(conn, file)
}

fn write_image(mut conn: Connection, file: &mut File) -> Result<String, Error> {
    // 锁定版 SQLite 的 sqlite3AddCheckConstraint 会跳过只读文件的 CHECK 约束。
    // 在内存中也查一次完整性，调用方在只读重开前后都会对照此处返回的原始摘要。
    check_integrity(&conn)?;
    // 序列化刚提交的新库，SQLite 无需按可被替换的路径创建任何文件或回滚日志。
    let image = conn.serialize(MAIN_DB)?;
    check_size(u64::try_from(image.len()).map_err(|_| Error::Limit)?)?;
    let digest = hash(&image);
    if file.metadata()?.len() != 0 || file.stream_position()? != 0 {
        return Err(Error::Invalid);
    }
    let first = usize::try_from(PAGE_BYTES).map_err(|_| Error::Limit)?;
    let (header, remaining) = image.split_at_checked(first).ok_or(Error::Invalid)?;
    file.write_all(header)?;
    #[cfg(test)]
    crate::storage::maintenance::checkpoint("writing");
    file.write_all(remaining)?;
    file.sync_all()?;
    drop(image);
    conn.close().map_err(|(_, error)| error)?;
    Ok(digest)
}

fn check_integrity(conn: &Connection) -> Result<(), Error> {
    // query_one 要求恰好一行，不能只检查第一条结果。
    let result = conn
        .pragma_query_one::<String>(None, "integrity_check")
        .map_err(|_| Error::Invalid)?;
    if result != "ok" {
        return Err(Error::Invalid);
    }
    Ok(())
}

pub(super) fn check_read_only(conn: &Connection) -> Result<(), Error> {
    check_integrity(conn)?;
    if conn.prepare("PRAGMA foreign_key_check")?.exists([])? {
        return Err(Error::Invalid);
    }
    Ok(())
}

pub(super) fn check_registry<'a>(
    tx: &Connection,
    digests: impl IntoIterator<Item = &'a str>,
) -> Result<(), Error> {
    let mut stmt = tx.prepare("SELECT digest FROM library_assets ORDER BY digest")?;
    let mut rows = stmt.query([])?;
    for expected in digests {
        let row = rows.next()?.ok_or(Error::Invalid)?;
        if row.get::<_, String>(0)? != expected {
            return Err(Error::Invalid);
        }
    }
    if rows.next()?.is_some() || tx.prepare("SELECT 1 FROM backup_exports")?.exists([])? {
        return Err(Error::Invalid);
    }
    Ok(())
}

pub(super) fn reopen(
    path: &Path,
    source: &Library,
    generation: &str,
    next_id: i64,
) -> Result<Library, Error> {
    let metadata = path.symlink_metadata()?;
    if !metadata.is_file() {
        return Err(Error::Invalid);
    }
    check_size(metadata.len())?;
    let mut conn = Connection::open_with_flags(
        path,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NOFOLLOW,
    )?;
    configure(&conn)?;
    conn.execute_batch("PRAGMA query_only=ON;")?;
    let tx = conn.transaction()?;
    check_read_only(&tx)?;
    check_registry(&tx, references(source))?;
    // 正式读取同时验证顺序连续、登记完整、代号有效，且版本零必须没有保存凭据。
    let library = Storage::read_library(&tx).map_err(|_| Error::Invalid)?;
    if library.version != source.version
        || library.generation != generation
        || library.revision != 0
        || library.next_material_id != next_id
        || library.materials != source.materials
    {
        return Err(Error::Invalid);
    }
    tx.commit()?;
    conn.close().map_err(|(_, error)| error)?;
    Ok(library)
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::PathBuf;

    use tempfile::{TempDir, tempdir};

    use super::*;
    use crate::storage::backup::BackupReader;

    const SOURCE: &[u8] = include_bytes!("../../../../tests/fixtures/backup-v1/valid.zip");
    const GENERATION: &str = "79ecd10a-8743-4d19-9104-6cdbb630f1a9";

    fn reconstructed() -> (TempDir, PathBuf, BackupReader) {
        let dir = tempdir().unwrap();
        let path = dir.path().canonicalize().unwrap().join("pageloop.db");
        let reader = BackupReader::open(SOURCE).unwrap();
        let mut file = File::create_new(&path).unwrap();
        let digest = create(&mut file, reader.candidate(), GENERATION, 16).unwrap();
        assert_eq!(hash(&fs::read(&path).unwrap()), digest);
        (dir, path, reader)
    }

    #[test]
    fn shared_objects_and_distinct_progress_survive_read_only_reopen() {
        let (dir, path, reader) = reconstructed();
        let before = fs::read(&path).unwrap();
        let library = reopen(&path, reader.candidate(), GENERATION, 16).unwrap();
        assert_eq!(library.materials, reader.candidate().materials);
        assert_eq!(library.materials[0].id, 3);
        assert_eq!(library.materials[1].id, 1);
        assert_ne!(library.materials[0].progress, library.materials[1].progress);
        assert_eq!(library.generation, GENERATION);
        assert_eq!((library.revision, library.next_material_id), (0, 16));
        let raw = Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_ONLY).unwrap();
        let clean: bool = raw
            .query_one(
                "SELECT request_id IS NULL AND fingerprint IS NULL
                AND (SELECT COUNT(*) FROM library_assets)=2
                AND NOT EXISTS(SELECT 1 FROM backup_exports)
             FROM library_meta",
                [],
                |row| row.get(0),
            )
            .unwrap();
        assert!(clean);
        assert_eq!(migration::version(&raw).unwrap(), 2);
        drop(raw);
        assert_eq!(fs::read(&path).unwrap(), before);
        assert_eq!(fs::read_dir(dir.path()).unwrap().count(), 1);
    }

    #[test]
    fn creation_requires_fresh_generation_and_both_id_bounds() {
        let reader = BackupReader::open(SOURCE).unwrap();
        let source = reader.candidate();
        let mut file = tempfile::tempfile().unwrap();
        assert_eq!(
            create(&mut file, source, &source.generation, 16),
            Err(Error::Invalid)
        );
        assert_eq!(
            create(&mut file, source, GENERATION, 5),
            Err(Error::Invalid)
        );
        assert_eq!(
            create(&mut file, source, GENERATION, MAX_SAFE_INTEGER + 1),
            Err(Error::Invalid)
        );
        let mut invalid: Library =
            serde_json::from_value(serde_json::to_value(source).unwrap()).unwrap();
        invalid.next_material_id = 3;
        assert_eq!(
            create(&mut file, &invalid, GENERATION, 16),
            Err(Error::Invalid)
        );
        assert_eq!(file.metadata().unwrap().len(), 0);
    }

    #[test]
    fn never_overwrites_an_existing_image_or_recreates_missing_files_on_read() {
        let (dir, path, reader) = reconstructed();
        let before = fs::read(&path).unwrap();
        let mut existing = File::options().write(true).open(&path).unwrap();
        assert_eq!(
            create(&mut existing, reader.candidate(), GENERATION, 16),
            Err(Error::Invalid)
        );
        assert_eq!(fs::read(&path).unwrap(), before);
        let missing = dir.path().join("missing.db");
        assert!(reopen(&missing, reader.candidate(), GENERATION, 16).is_err());
        assert!(!missing.exists());
    }

    #[cfg(unix)]
    #[test]
    fn sqlite_reopen_rejects_file_and_directory_symlinks() {
        use std::os::unix::fs::symlink;

        let (_dir, path, reader) = reconstructed();
        let before = fs::read(&path).unwrap();
        let other = tempdir().unwrap();
        let root = other.path().canonicalize().unwrap();
        symlink(&path, root.join("file")).unwrap();
        symlink(path.parent().unwrap(), root.join("dir")).unwrap();
        assert!(reopen(&root.join("file"), reader.candidate(), GENERATION, 16).is_err());
        assert!(
            reopen(
                &root.join("dir/pageloop.db"),
                reader.candidate(),
                GENERATION,
                16
            )
            .is_err()
        );
        assert_eq!(fs::read(&path).unwrap(), before);
    }

    #[test]
    fn database_size_is_bounded_before_reading() {
        assert_eq!(check_size(0), Err(Error::Invalid));
        assert_eq!(check_size(32 * 1024 * 1024), Ok(()));
        let (_dir, path, reader) = reconstructed();
        let file = File::options().write(true).open(&path).unwrap();
        file.set_len(32 * 1024 * 1024 + 1).unwrap();
        assert_eq!(
            reopen(&path, reader.candidate(), GENERATION, 16).unwrap_err(),
            Error::Limit
        );
    }

    // 修改后依然能正常启动读清单，目标断言必须由额外的恢复校验拦截。
    fn reject_after_change(sql: &str) {
        let (_dir, path, reader) = reconstructed();
        let conn = Connection::open(&path).unwrap();
        conn.execute_batch(sql).unwrap();
        Storage::read_library(&conn).unwrap();
        drop(conn);
        let before = fs::read(&path).unwrap();
        assert_eq!(
            reopen(&path, reader.candidate(), GENERATION, 16).unwrap_err(),
            Error::Invalid
        );
        assert_eq!(fs::read(&path).unwrap(), before);
    }

    #[test]
    fn check_violations_must_stop_serialization_before_the_disk_is_touched() {
        let reader = BackupReader::open(SOURCE).unwrap();
        let mut conn = Connection::open_in_memory().unwrap();
        configure(&conn).unwrap();
        populate(&mut conn, reader.candidate(), GENERATION, 16).unwrap();
        conn.execute_batch(
            "CREATE TABLE witness (value INTEGER CHECK(value>0));
             PRAGMA ignore_check_constraints=ON;
             INSERT INTO witness VALUES (0),(-1);
             PRAGMA ignore_check_constraints=OFF;",
        )
        .unwrap();
        Storage::read_library(&conn).unwrap();
        let mut file = tempfile::tempfile().unwrap();
        assert_eq!(write_image(conn, &mut file), Err(Error::Invalid));
        assert_eq!(file.metadata().unwrap().len(), 0);
    }

    #[test]
    fn disk_integrity_check_must_reject_a_broken_freelist_even_with_a_readable_catalog() {
        let (_dir, path, reader) = reconstructed();
        // SQLite 文件头第 36 字节开始的四字节大端整数是空闲页总数。
        let mut image = fs::read(&path).unwrap();
        image[36..40].copy_from_slice(&u32::MAX.to_be_bytes());
        fs::write(&path, &image).unwrap();
        let raw = Connection::open_with_flags(&path, OpenFlags::SQLITE_OPEN_READ_ONLY).unwrap();
        Storage::read_library(&raw).unwrap();
        drop(raw);
        assert_eq!(
            reopen(&path, reader.candidate(), GENERATION, 16).unwrap_err(),
            Error::Invalid
        );
        assert_eq!(fs::read(&path).unwrap(), image);
    }

    #[test]
    fn foreign_key_check_must_cover_more_than_the_catalog_and_order() {
        reject_after_change(
            "PRAGMA foreign_keys=OFF;
             CREATE TABLE witness (entry INTEGER REFERENCES library_entries(id));
             INSERT INTO witness VALUES (42);",
        );
    }

    #[test]
    fn a_valid_but_different_order_must_fail() {
        reject_after_change(
            "DELETE FROM library_order; INSERT INTO library_order VALUES (0,1),(1,3);",
        );
    }

    #[test]
    fn a_valid_but_different_study_record_must_fail() {
        reject_after_change(
            "UPDATE library_entries SET progress=(SELECT progress FROM library_entries WHERE id=3) WHERE id=1;",
        );
    }

    #[test]
    fn another_valid_commit_cannot_be_present_in_the_candidate() {
        reject_after_change(
            "UPDATE library_meta SET revision=1,request_id='0:9e00b178-c26f-4c0e-a868-b267f652884f',
                fingerprint=lower(hex(zeroblob(32)));",
        );
    }

    #[test]
    fn even_acknowledged_export_logs_cannot_cross_generations() {
        reject_after_change(
            "INSERT INTO backup_exports VALUES (
                'bc5808aa-eac1-4d99-875b-22c81eb6e190','dc2dca8e-8bbc-4749-b000-6ca96b77af86',
                'dir','file',lower(hex(zeroblob(32))),'{}','published',1);",
        );
    }
}
