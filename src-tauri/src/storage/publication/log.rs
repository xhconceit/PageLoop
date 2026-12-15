//! 只写导出日志，不改学习版本、下一编号或保存请求凭据。
use super::target::{Pending, Verified};
use super::{
    super::{check_database, generation, migration},
    Error, Receipt, Storage, Target,
};
use rusqlite::{Connection, OptionalExtension, TransactionBehavior, params};

impl Storage {
    // 发布记录也会改变数据库字节。新库完成业务试读并签收之前，封存内容必须可重验。
    pub(crate) fn require_backup_ready(&self) -> Result<(), Error> {
        if self.managed.as_ref().is_some_and(|lease| !lease.writable()) {
            return Err(Error::RecoveryRequired);
        }
        Ok(())
    }
}

fn transaction<T>(
    storage: &Storage,
    run: impl FnOnce(&Connection) -> Result<T, Error>,
) -> Result<T, Error> {
    storage.require_backup_ready()?;
    let mut conn = storage.connection().map_err(|_| Error::Io)?;
    let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
    check_database(&tx, &storage.disk).map_err(|_| Error::Conflict)?;
    migration::check_version(&tx).map_err(|_| Error::Conflict)?;
    let value = run(&tx)?;
    check_database(&tx, &storage.disk).map_err(|_| Error::Conflict)?;
    tx.commit()?;
    Ok(value)
}

pub(super) fn reserve(
    storage: &Storage,
    operation: &str,
    target: &Target,
    temp: &Pending,
    receipt: &Receipt,
) -> Result<(), Error> {
    let data = serde_json::to_string(receipt).map_err(|_| Error::Invalid)?;
    transaction(storage, |tx| {
        if generation(tx).map_err(|_| Error::Invalid)? != receipt.source_generation {
            return Err(Error::Conflict);
        }
        let changed = tx.execute(
            "INSERT INTO backup_exports(
                operation_id, backup_id, directory_id, file_id, digest, receipt, state)
             VALUES (?1,?2,?3,?4,?5,?6,'pending') ON CONFLICT DO NOTHING",
            params![
                operation,
                receipt.backup_id,
                target.id,
                temp.id,
                receipt.sha256,
                data
            ],
        )?;
        if changed != 1 {
            return Err(Error::Busy);
        }
        Ok(())
    })
}

// 只从固定列读取核对信息。数据库中的内容也不能直接成为用于文件操作的路径。
struct Record {
    operation: String,
    directory_id: String,
    file_id: String,
    receipt: Receipt,
    state: String,
}

fn lookup(
    conn: &Connection,
    operation: Option<&str>,
    directory: Option<&str>,
) -> Result<Option<Record>, Error> {
    let row = conn
        .query_row(
            "SELECT operation_id, backup_id, file_id, digest, receipt, state,directory_id
             FROM backup_exports WHERE operation_id=?1 OR
             (directory_id=?2 AND state IN ('pending','published') AND acknowledged=0)",
            params![operation, directory],
            |row| {
                Ok((
                    row.get::<_, String>(0)?,
                    row.get::<_, String>(1)?,
                    row.get::<_, String>(2)?,
                    row.get::<_, String>(3)?,
                    row.get::<_, String>(4)?,
                    row.get::<_, String>(5)?,
                    row.get::<_, String>(6)?,
                ))
            },
        )
        .optional()?;
    let Some((operation, backup, file_id, digest, data, state, directory_id)) = row else {
        return Ok(None);
    };
    let receipt: Receipt = serde_json::from_str(&data).map_err(|_| Error::Uncertain)?;
    if !receipt.valid()
        || receipt.backup_id != backup
        || receipt.sha256 != digest
        || generation(conn).map_err(|_| Error::Invalid)? != receipt.source_generation
    {
        return Err(Error::Uncertain);
    }
    Ok(Some(Record {
        operation,
        directory_id,
        file_id,
        receipt,
        state,
    }))
}

pub(super) fn result(storage: &Storage, operation: &str) -> Result<Receipt, Error> {
    let conn = storage.connection().map_err(|_| Error::Io)?;
    match lookup(&conn, Some(operation), None)? {
        Some(record) if record.state == "published" => Ok(record.receipt),
        Some(_) => Err(Error::Uncertain),
        None => Err(Error::Invalid),
    }
}

fn mark(conn: &Connection, id: &str, state: &str) -> Result<(), Error> {
    let rows = conn.execute(
        "UPDATE backup_exports SET state=?1 WHERE operation_id=?2 AND state='pending'",
        params![state, id],
    )?;
    if rows != 1 {
        return Err(Error::Uncertain);
    }
    Ok(())
}

// 先提交 pending，再进入全新的事务串行处理短暂的移动步骤。
// 移动后即使进程中断也只会核对原件，不会重做移动。
pub(super) fn move_once(
    storage: &Storage,
    operation: &str,
    target: &Target,
    temp: &Pending,
    receipt: &Receipt,
) -> Result<(), Error> {
    transaction(storage, |tx| {
        let current = lookup(tx, None, Some(&target.id))?.ok_or(Error::Uncertain)?;
        if current.operation != operation
            || current.state != "pending"
            || current.file_id != temp.id
            || current.receipt != *receipt
        {
            return Err(Error::Uncertain);
        }
        let result = target.move_file(storage, temp, receipt);
        if result.is_err() {
            mark(tx, operation, "unconfirmed")?;
        }
        Ok(result)
    })
    .map_err(|_| Error::Pending)?
}

pub(super) fn complete(
    storage: &Storage,
    id: &str,
    target: &Target,
    verified: &Verified,
    receipt: &Receipt,
) -> Result<(), Error> {
    transaction(storage, |tx| {
        let current = lookup(tx, Some(id), None)?.ok_or(Error::Uncertain)?;
        if current.directory_id != target.id
            || current.file_id != verified.id
            || current.receipt != *receipt
        {
            return Err(Error::Uncertain);
        }
        if current.state == "published" {
            return target.recheck(storage, receipt, verified);
        }
        mark(tx, id, "published")?;
        let saved = lookup(tx, Some(id), None)?.ok_or(Error::Uncertain)?;
        if saved.state != "published"
            || saved.directory_id != target.id
            || saved.file_id != verified.id
            || saved.receipt != *receipt
        {
            return Err(Error::Uncertain);
        }
        target.recheck(storage, receipt, verified)
    })
    .map_err(|_| Error::Pending)
}

// 页面已收到并核对回执，才释放这个目录的未确认记录。重复确认只作用于同一个摘要。
pub(super) fn acknowledge(storage: &Storage, backup_id: &str, sha256: &str) -> Result<(), Error> {
    transaction(storage, |tx| {
        let updated = tx.execute(
            "UPDATE backup_exports SET acknowledged=1 WHERE backup_id=?1 AND digest=?2
             AND state='published' AND json_extract(receipt,'$.sourceGeneration')=
             (SELECT generation FROM library_identity WHERE id=1)",
            params![backup_id, sha256],
        )?;
        if updated != 1 {
            return Err(Error::Invalid);
        }
        Ok(())
    })
}

// 只有用户再次选择同一目录，或原操作授权仍有效时，才允许重新打开成品。
// 无法确认时保留文件和记录，本次操作不另建第二份。
pub(super) fn reconcile(
    storage: &Storage,
    target: &Target,
    expected: Option<&str>,
) -> Result<Option<Receipt>, Error> {
    let record = {
        let conn = storage.connection().map_err(|_| Error::Io)?;
        lookup(&conn, None, Some(&target.id))?
    };
    let Some(record) = record else {
        return expected.map(|id| result(storage, id)).transpose();
    };
    if let Some(id) = expected
        && id != record.operation
    {
        return result(storage, id).map(Some);
    }
    let verified = target
        .confirm(storage, &record.file_id, &record.receipt, None)
        .ok();
    transaction(storage, |tx| {
        // 与其他进程刚完成的移动或回执提交串行化，不能用之前的缺失判断推翻新结果。
        let current = lookup(tx, Some(&record.operation), None)?.ok_or(Error::Uncertain)?;
        if current.receipt != record.receipt
            || current.file_id != record.file_id
            || current.directory_id != target.id
        {
            return Err(Error::Uncertain);
        }
        if current.state == "published" {
            return Ok(verified
                .is_some_and(|file| target.recheck(storage, &record.receipt, &file).is_ok()));
        }
        if current.state != "pending" {
            return Ok(false);
        }
        let file = verified.or_else(|| {
            target
                .confirm(storage, &record.file_id, &record.receipt, None)
                .ok()
        });
        let ok = file.is_some();
        mark(
            tx,
            &record.operation,
            if ok { "published" } else { "unconfirmed" },
        )?;
        if let Some(file) = file {
            target
                .recheck(storage, &record.receipt, &file)
                .map_err(|_| Error::Uncertain)?;
        }
        Ok(ok)
    })?
    .then_some(record.receipt)
    .map(Some)
    .ok_or(Error::Uncertain)
}
