//! 资料库永不改名。只有这里的 head 与 committed 回执在同一事务提交后才改变选择。
use rusqlite::{Connection, OpenFlags, OptionalExtension, TransactionBehavior, params};
use serde::{Deserialize, Serialize};
use std::path::PathBuf;

use super::{
    Error, Gate, Kind, Receipt, Seal,
    layout::exists,
    startup::Enrollment,
    target::{Binding, Identity},
    valid_key,
};
use crate::storage::{assets::valid_digest, disk::Directory, valid_uuid_v4};

const REQUIRED: Error = Error::RecoveryRequired;
const SCHEMA: &str = include_str!("control.sql");

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Plan {
    pub(super) receipt: Receipt,
    pub(super) prior: Option<String>,
    pub(super) target: Binding,
    pub(super) source_generation: String,
    pub(super) source_revision: i64,
    pub(super) source_next: i64,
    pub(super) next: i64,
    pub(super) empty: bool,
    pub(super) sha256: String,
}

fn encode(value: &impl Serialize) -> Result<String, Error> {
    serde_json::to_string(value).map_err(|_| Error::Invalid)
}

fn decode<T: serde::de::DeserializeOwned>(value: &str) -> Result<T, Error> {
    serde_json::from_str(value).map_err(|_| REQUIRED)
}

pub(super) struct Control {
    conn: Connection,
    pub(super) gate: Gate,
    pub(super) identity: Option<Identity>,
    pub(super) enrollment: Option<Enrollment>,
    pub(super) current: Option<Receipt>,
    pub(super) pending: Option<Seal>,
}

fn connect(gate: &Gate) -> Result<Connection, Error> {
    gate.validate()?;
    let conn = Connection::open_with_flags(
        &gate.database,
        OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NOFOLLOW,
    )?;
    conn.busy_timeout(std::time::Duration::from_secs(3))?;
    conn.execute_batch("PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL; PRAGMA fullfsync=ON;")?;
    if !conn.pragma_query_one::<bool>(None, "foreign_keys")?
        || conn.pragma_query_one::<i64>(None, "synchronous")? != 2
        || conn.pragma_query_one::<String>(None, "journal_mode")? != "delete"
    {
        return Err(REQUIRED);
    }
    gate.validate()?;
    Ok(conn)
}

// 已登记过的候选可以因中断而不完整，目录里出现没有操作记录的库则不能推断选择。
fn check_inventory(conn: &Connection, gate: &Gate) -> Result<(), Error> {
    let mut stmt = conn.prepare("SELECT generation FROM operations")?;
    let mut present = Vec::new();
    for key in stmt.query_map([], |row| row.get::<_, String>(0))? {
        let key = key?;
        let path = gate.path(Some(&key))?;
        if exists(&path)? {
            Directory::open_root(&path)?;
            present.push(key);
        }
    }
    if !Directory::open_root(&gate.libraries)?
        .matches_entries(present.iter().map(String::as_str).collect())?
    {
        return Err(REQUIRED);
    }
    Ok(())
}

// 共享锁只能约束遵守协议的实例。处理请求时还要防止控制记录被外部程序原地改写。
pub(super) fn check_selection(
    gate: &Gate,
    identity: &Identity,
    current: Option<&Receipt>,
) -> Result<(), Error> {
    gate.validate()?;
    let conn = Connection::open_with_flags(
        &gate.database,
        OpenFlags::SQLITE_OPEN_READ_ONLY | OpenFlags::SQLITE_OPEN_NOFOLLOW,
    )?;
    conn.execute_batch("PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON; PRAGMA query_only=ON;")?;
    let valid = match current {
        None => conn
            .prepare(
                "SELECT 1 FROM selection WHERE id=1 AND head IS NULL AND enrollment IS NULL
                 AND anchor=?1 AND original=?2
                 AND NOT EXISTS (SELECT 1 FROM operations WHERE phase='committed')",
            )?
            .exists(params![gate.anchor, encode(identity)?])?,
        Some(receipt) => conn
            .prepare(
                "SELECT 1 FROM selection s JOIN operations o ON o.id=s.head
                 WHERE s.id=1 AND s.anchor=?1 AND o.id=?2 AND o.generation=?3 AND o.receipt=?4
                 AND o.phase='committed' AND o.serial=(SELECT MAX(serial) FROM operations)",
            )?
            .exists(params![
                gate.anchor,
                receipt.operation_id,
                identity.generation,
                encode(receipt)?
            ])?,
    };
    if !valid {
        return Err(REQUIRED);
    }
    Ok(())
}

impl Control {
    pub(super) fn init(gate: &Gate, enrollment: &Enrollment) -> Result<(), Error> {
        let mut conn = connect(gate)?;
        let tx = conn.transaction_with_behavior(TransactionBehavior::Immediate)?;
        tx.execute_batch(SCHEMA)?;
        tx.execute(
            "INSERT INTO selection(id,anchor,original,enrollment) VALUES(1,?1,'null',?2)",
            params![gate.anchor, encode(enrollment)?],
        )?;
        gate.validate()?;
        tx.commit()?;
        Directory::open_root(gate.database.parent().ok_or(REQUIRED)?)?.sync()?;
        Ok(())
    }

    pub(super) fn register(&mut self, original: Option<Identity>) -> Result<(), Error> {
        self.gate.validate()?;
        let updated = self.conn.execute(
            "UPDATE selection SET original=?1,enrollment=NULL
             WHERE id=1 AND anchor=?2 AND head IS NULL AND enrollment=?3 AND NOT EXISTS (SELECT 1 FROM operations)",
            params![encode(&original)?, self.gate.anchor, encode(&self.enrollment)?],
        )?;
        if updated != 1 {
            return Err(REQUIRED);
        }
        self.enrollment = None;
        self.identity = original;
        Ok(())
    }

    pub(super) fn read(gate: Gate) -> Result<Self, Error> {
        let mut conn = connect(&gate)?;
        let tx = conn.transaction()?;
        if tx.pragma_query_one::<i64>(None, "user_version")? != 1
            || tx.pragma_query_one::<String>(None, "integrity_check")? != "ok"
            || tx.prepare("PRAGMA foreign_key_check")?.exists([])?
            || tx
                .prepare("SELECT 1 FROM sqlite_schema WHERE type='trigger'")?
                .exists([])?
        {
            return Err(REQUIRED);
        }
        let (anchor, original, head): (String, String, Option<String>) = tx.query_row(
            "SELECT anchor,original,head FROM selection WHERE id=1",
            [],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
        )?;
        if gate.anchor != anchor {
            return Err(REQUIRED);
        }
        let mut identity: Option<Identity> = decode(&original)?;
        let enrollment: Option<String> =
            tx.query_row("SELECT enrollment FROM selection WHERE id=1", [], |row| {
                row.get(0)
            })?;
        let enrollment = enrollment
            .as_deref()
            .map(decode::<Enrollment>)
            .transpose()?;
        if enrollment.is_some()
            && (identity.is_some()
                || tx.prepare("SELECT 1 FROM operations")?.exists([])?
                || Directory::open_root(&gate.libraries)?.has_entries()?)
        {
            return Err(REQUIRED);
        }
        check_inventory(&tx, &gate)?;
        let mut current: Option<Receipt> = None;
        let mut pending = None;
        // 每一条提交都应当接续上一条，禁止从候选目录或时间戳推断当前库。
        {
            let mut stmt = tx.prepare(
                "SELECT id,generation,plan,seal,receipt,acknowledged,confirmed_empty,prior
                 FROM operations WHERE phase='committed' ORDER BY serial",
            )?;
            let mut rows = stmt.query([])?;
            while let Some(row) = rows.next()? {
                let plan: Plan = decode(&row.get::<_, String>(2)?)?;
                let seal: Seal = decode(&row.get::<_, String>(3)?)?;
                let receipt: Receipt = decode(&row.get::<_, String>(4)?)?;
                if receipt != plan.receipt
                    || receipt.operation_id != row.get::<_, String>(0)?
                    || receipt.generation != row.get::<_, String>(1)?
                    || receipt.generation != seal.generation()
                    || !valid_key(&receipt.operation_id)
                    || !valid_key(&receipt.generation)
                    || !valid_digest(&plan.sha256)
                    || !valid_uuid_v4(&plan.source_generation)
                    || plan.empty != row.get::<_, bool>(6)?
                    || plan.prior != row.get::<_, Option<String>>(7)?
                    || plan.next
                        != plan.source_next.max(
                            plan.target
                                .point
                                .as_ref()
                                .map_or(1, |point| point.next_material_id),
                        )
                    || plan
                        .source_generation
                        .eq_ignore_ascii_case(&receipt.generation)
                    || plan.prior.as_deref() != current.as_ref().map(|r| r.operation_id.as_str())
                    || plan.target.key.as_deref() != current.as_ref().map(|r| r.generation.as_str())
                {
                    return Err(REQUIRED);
                }
                identity = Some(Identity {
                    root: seal.root_id().into(),
                    database: seal.database_id().into(),
                    generation: receipt.generation.clone(),
                });
                current = Some(receipt);
                pending = (!row.get::<_, bool>(5)?).then_some(seal);
            }
        }
        if head.as_deref() != current.as_ref().map(|r| r.operation_id.as_str()) {
            return Err(REQUIRED);
        }
        tx.commit()?;
        gate.validate()?;
        Ok(Self {
            conn,
            enrollment,
            gate,
            identity,
            current,
            pending,
        })
    }

    pub(super) fn path(&self) -> Result<PathBuf, Error> {
        self.gate
            .path(self.current.as_ref().map(|r| r.generation.as_str()))
    }

    pub(super) fn head(&self) -> Option<String> {
        self.current.as_ref().map(|r| r.operation_id.clone())
    }

    pub(super) fn active(&self) -> Result<Binding, Error> {
        let mut active = Binding::observe(
            &self.gate,
            self.current.as_ref().map(|r| r.generation.as_str()),
            self.identity.as_ref(),
        )?;
        if self
            .pending
            .as_ref()
            .is_some_and(|seal| seal.verify(&self.gate.libraries).is_err())
        {
            active.damaged();
        }
        Ok(active)
    }

    pub(super) fn history(&self) -> Result<Vec<Binding>, Error> {
        let mut statement = self
            .conn
            .prepare("SELECT plan FROM operations WHERE phase='committed' ORDER BY serial DESC")?;
        let rows = statement.query_map([], |row| row.get::<_, String>(0))?;
        rows.map(|row| Ok(decode::<Plan>(&row?)?.target)).collect()
    }

    pub(super) fn retained(&self, generation: &str) -> Result<Binding, Error> {
        let binding = self
            .history()?
            .into_iter()
            .find(|item| {
                item.point
                    .as_ref()
                    .is_some_and(|p| p.generation == generation)
            })
            .ok_or(Error::Invalid)?;
        binding.verify_retained(&self.gate)?;
        Ok(binding)
    }

    pub(super) fn exclude_legacy(&self) -> Result<(), Error> {
        let mut paths = vec![self.gate.legacy.join("pageloop.db")];
        let mut stmt = self
            .conn
            .prepare("SELECT generation FROM operations WHERE phase='committed'")?;
        for id in stmt.query_map([], |r| r.get::<_, String>(0))? {
            paths.push(self.gate.path(Some(&id?))?.join("pageloop.db"));
        }
        let mut existing = Vec::new();
        for path in paths {
            if exists(&path)? {
                super::layout::file_id(&path)?;
                existing.push(path);
            }
        }
        crate::legacy_instances::ensure_absent(&existing, &self.gate.legacy).map_err(|e| {
            match e.kind() {
                std::io::ErrorKind::Unsupported => Error::Unsupported,
                std::io::ErrorKind::PermissionDenied => Error::Permission,
                _ => Error::Busy,
            }
        })
    }

    pub(super) fn interrupted(&self) -> Result<bool, Error> {
        Ok(self
            .conn
            .prepare(
                "SELECT 1 FROM operations WHERE phase IN ('building','sealed') AND prior IS ?1",
            )?
            .exists([self.head()])?)
    }

    pub(super) fn begin(&self, plan: &Plan) -> Result<(), Error> {
        self.gate.validate()?;
        if plan.prior != self.head() || self.result(&plan.receipt.operation_id)?.is_some() {
            return Err(Error::Conflict);
        }
        self.conn.execute(
            "INSERT INTO operations(id,generation,prior,plan,phase) VALUES(?1,?2,?3,?4,'building')",
            params![
                plan.receipt.operation_id,
                plan.receipt.generation,
                plan.prior,
                encode(plan)?
            ],
        )?;
        Ok(())
    }

    pub(super) fn seal(&self, plan: &Plan, seal: &Seal) -> Result<(), Error> {
        self.gate.validate()?;
        let updated = self.conn.execute(
            "UPDATE operations SET phase='sealed',seal=?1
             WHERE id=?2 AND plan=?3 AND (phase='building' OR (phase='sealed' AND seal=?1))",
            params![encode(seal)?, plan.receipt.operation_id, encode(plan)?],
        )?;
        if updated != 1 {
            return Err(Error::Conflict);
        }
        Ok(())
    }

    pub(super) fn cancel(&self, id: &str) -> Result<(), Error> {
        self.gate.validate()?;
        if self.result(id)?.is_some() {
            return Err(Error::Conflict);
        }
        self.conn.execute(
            "UPDATE operations SET phase='cancelled' WHERE id=?1 AND phase IN ('building','sealed')",
            [id],
        )?;
        Ok(())
    }

    pub(super) fn result(&self, id: &str) -> Result<Option<(Plan, bool)>, Error> {
        let entry: Option<(String, bool)> = self
            .conn
            .query_row(
                "SELECT plan,confirmed_empty FROM operations WHERE id=?1 AND phase='committed'",
                [id],
                |r| Ok((r.get(0)?, r.get(1)?)),
            )
            .optional()?;
        entry
            .map(|(plan, empty)| Ok((decode(&plan)?, empty)))
            .transpose()
    }

    pub(super) fn commit(
        &mut self,
        plan: &Plan,
        seal: &Seal,
        empty: bool,
        recheck: impl FnOnce(&Gate) -> Result<(), Error>,
    ) -> Result<Receipt, Error> {
        let receipt = &plan.receipt;
        if plan.prior != self.head() || plan.empty != empty {
            return Err(Error::Conflict);
        }
        if receipt.kind == Kind::Rollback {
            self.retained(&plan.source_generation)?;
        }
        seal.verify(&self.gate.libraries)?;
        self.exclude_legacy()?;
        if plan.target != self.active()? {
            return Err(Error::Conflict);
        }
        let tx = self
            .conn
            .transaction_with_behavior(TransactionBehavior::Immediate)?;
        let recorded = tx.execute(
            "UPDATE operations SET phase='committed',receipt=?1,confirmed_empty=?2,
                    serial=(SELECT COALESCE(MAX(serial),0)+1 FROM operations)
             WHERE id=?3 AND plan=?4 AND seal=?5 AND phase='sealed' AND generation=?6 AND prior IS ?7",
            params![
                encode(receipt)?,
                empty,
                receipt.operation_id,
                encode(plan)?,
                encode(seal)?,
                receipt.generation,
                plan.prior,
            ],
        )?;
        let changed = tx.execute(
            "UPDATE selection SET head=?1 WHERE id=1 AND head IS ?2 AND anchor=?3",
            params![receipt.operation_id, plan.prior, self.gate.anchor],
        )?;
        if recorded != 1 || changed != 1 {
            return Err(Error::Conflict);
        }
        // 之前的全量校验可能耗时。提交前用仍然持有的句柄做最后一轮身份复核。
        recheck(&self.gate)?;
        plan.target.check_files(&self.gate)?;
        self.gate.validate()?;
        #[cfg(test)]
        super::checkpoint("before_commit");
        tx.commit().map_err(|_| Error::Uncertain)?;
        #[cfg(test)]
        super::checkpoint("after_commit");
        self.gate.validate().map_err(|_| Error::Uncertain)?;
        Ok(receipt.clone())
    }
}

pub(super) fn acknowledge(gate: &Gate, receipt: &Receipt) -> Result<(), Error> {
    let conn = connect(gate)?;
    let changed = conn.execute(
        "UPDATE operations SET acknowledged=1 WHERE id=?1 AND generation=?2 AND receipt=?3 AND phase='committed'
         AND id=(SELECT head FROM selection WHERE id=1 AND anchor=?4)",
        params![receipt.operation_id, receipt.generation, encode(receipt)?, gate.anchor],
    )?;
    if changed != 1 {
        return Err(Error::Conflict);
    }
    Ok(())
}
