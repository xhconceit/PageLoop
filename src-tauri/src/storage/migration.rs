use rusqlite::{Connection, OptionalExtension};

use super::{
    Disk, MAX_SAFE_INTEGER, SCHEMA_VERSION, Source, Storage, StoredMaterial, assets,
    database_error, new_uuid_v4, save_order, write_transaction,
};

#[cfg(test)]
#[path = "migration_tests.rs"]
mod tests;

pub(super) fn version(conn: &Connection) -> Result<i64, String> {
    conn.query_row("PRAGMA user_version", [], |row| row.get(0))
        .map_err(database_error)
}

pub(super) fn check_version(conn: &Connection) -> Result<(), String> {
    if version(conn)? != SCHEMA_VERSION {
        return Err("资料库版本不兼容，请使用匹配版本的 PageLoop。".into());
    }
    Ok(())
}

pub(super) fn initialize(conn: &mut Connection, disk: &Disk) -> Result<(), String> {
    write_transaction(conn, disk, |tx, files| {
        match version(tx)? {
            0 => initialize_v1(tx, disk, files)?,
            1 => {}
            _ => return check_version(tx),
        }
        let generation = new_uuid_v4()?;
        initialize_v2(tx, &generation).map_err(database_error)?;
        // 在同一事务内核对升级结果。缺项、旧凭据损坏或顺序异常都必须回滚。
        if Storage::read_library(tx)?.generation != generation {
            return Err("无法确认资料库代号，已中止升级。".into());
        }
        Ok(())
    })
}

// 升级旧库和重建候选库共用结构。独立的单行身份表避免重写 v1 元数据及最后一笔保存回执。
pub(super) fn initialize_v2(tx: &Connection, generation: &str) -> rusqlite::Result<()> {
    tx.execute_batch(
        "CREATE TABLE library_identity (
            id INTEGER PRIMARY KEY CHECK (id=1),
            generation TEXT NOT NULL CHECK (length(generation)=36)
        ) STRICT;",
    )?;
    tx.execute(
        "INSERT INTO library_identity(id,generation) VALUES (1,?1)",
        [generation],
    )?;
    tx.execute_batch(include_str!("backup_log.sql"))?;
    tx.pragma_update(None, "user_version", SCHEMA_VERSION)
}

fn initialize_v1(tx: &Connection, disk: &Disk, files: &mut assets::Files) -> Result<(), String> {
    let mut stmt = tx.prepare(
            "SELECT name FROM sqlite_schema WHERE type='table' AND name NOT GLOB 'sqlite_*' ORDER BY name"
        ).map_err(database_error)?;
    let tables = stmt
        .query_map([], |row| row.get::<_, String>(0))
        .map_err(database_error)?
        .collect::<rusqlite::Result<Vec<_>>>()
        .map_err(database_error)?;
    if tables.is_empty() {
        disk.check_empty()?;
    } else if tables != ["materials", "reader_session"] {
        return Err("无法识别旧资料库，请检查数据库是否完整。".into());
    }
    tx.execute_batch(include_str!("library.sql"))
        .map_err(database_error)?;
    if !tables.is_empty() {
        migrate_session(tx, disk, files)?;
    }
    Ok(())
}

struct LegacySession {
    book_id: i64,
    quiz_id: Option<i64>,
    section_index: i64,
}

fn migrate_session(tx: &Connection, disk: &Disk, files: &mut assets::Files) -> Result<(), String> {
    // AUTOINCREMENT 记录着已经分配过的编号，即使对应的资料已被删除也不能复用。
    let highest: i64 = tx
        .query_row(
            "SELECT MAX(COALESCE((SELECT MAX(id) FROM materials),0),
                    COALESCE((SELECT seq FROM sqlite_sequence WHERE name='materials'),0))",
            [],
            |row| row.get(0),
        )
        .map_err(database_error)?;
    if !(0..MAX_SAFE_INTEGER).contains(&highest) {
        return Err("旧资料库编号异常，请检查备份。".into());
    }
    let next_id = highest + 1;
    tx.execute(
        "UPDATE library_meta SET next_material_id=?1 WHERE id=1",
        [next_id],
    )
    .map_err(database_error)?;
    let current = tx.query_row(
        "SELECT book_material_id,quiz_material_id,selected_section_index FROM reader_session WHERE id=1",
        [], |row| Ok(LegacySession {
            book_id: row.get(0)?,
            quiz_id: row.get(1)?,
            section_index: row.get(2)?,
        })
    ).optional().map_err(database_error)?;
    let Some(session) = current else {
        let has_materials: bool = tx
            .query_row("SELECT EXISTS(SELECT 1 FROM materials)", [], |row| {
                row.get(0)
            })
            .map_err(database_error)?;
        if has_materials {
            return Err("旧资料库缺少阅读会话，请恢复完整备份后重试。".into());
        }
        return disk.check_empty();
    };
    let book = source(tx, disk, files, session.book_id, "book")?;
    let quiz = session
        .quiz_id
        .map(|id| source(tx, disk, files, id, "quiz"))
        .transpose()?;
    let item = StoredMaterial {
        id: session.book_id,
        material_name: book.file_name.clone(),
        book,
        quiz,
        progress: super::Progress::initial(session.section_index),
    };
    item.validate(next_id)?;
    item.save(tx)?;
    save_order(tx, &[item.id])
}

fn source(
    tx: &Connection,
    disk: &Disk,
    files: &mut assets::Files,
    id: i64,
    kind: &str,
) -> Result<Source, String> {
    if !(1..MAX_SAFE_INTEGER).contains(&id) {
        return Err("旧资料库编号异常，请检查备份。".into());
    }
    let (file_name, relative): (String, String) = tx
        .query_row(
            "SELECT file_name,rel_path FROM materials WHERE id=?1 AND kind=?2",
            (id, kind),
            |row| Ok((row.get(0)?, row.get(1)?)),
        )
        .map_err(database_error)?;
    let data = disk.legacy(&relative)?;
    let digest = assets::hash(&data);
    files.add(tx, &digest, &data)?;
    Ok(Source { file_name, digest })
}
