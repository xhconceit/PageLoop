//! 首次接管和日常启动分离。已登记之后永远不对活动库使用 CREATE 或自动迁移。
use rusqlite::{Connection, OpenFlags};
use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::{
    Mutex,
    atomic::{AtomicBool, Ordering},
};

use super::{
    Control, Error, Gate, Receipt, control,
    layout::exists,
    target::{Binding, Identity},
};
use crate::storage::{Disk, Storage, check_database, generation, migration, publication::Boundary};

pub(in crate::storage) struct Lease {
    gate: Gate,
    identity: Identity,
    receipt: Option<Receipt>,
    acknowledged: AtomicBool,
}

impl Lease {
    pub(in crate::storage) fn check(&self, conn: &Connection) -> Result<(), Error> {
        control::check_selection(&self.gate, &self.identity, self.receipt.as_ref())?;
        let path = self
            .gate
            .path(self.receipt.as_ref().map(|r| r.generation.as_str()))?;
        if self.identity
            != Identity::read(
                &path,
                generation(conn).map_err(|_| Error::RecoveryRequired)?,
            )?
        {
            return Err(Error::Conflict);
        }
        Ok(())
    }

    pub(in crate::storage) fn writable(&self) -> bool {
        self.acknowledged.load(Ordering::Acquire)
    }
}

impl Boundary for Lease {
    fn external(&self, path: &Path) -> Result<(), Error> {
        self.gate.external(path)
    }
}

// 接管前先持久记录可重试的身份。即使第一次读取失败，也不允许重试时换成另一份同名库。
#[derive(Serialize, Deserialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub(super) struct Enrollment {
    root: Option<String>,
    database: Option<String>,
    maintenance: bool,
}

impl Enrollment {
    fn read(gate: &Gate, maintenance: bool) -> Result<Self, Error> {
        let db = gate.legacy.join("pageloop.db");
        let root = if exists(&gate.legacy)? {
            Some(crate::storage::disk::Directory::open_root(&gate.legacy)?.identity()?)
        } else {
            None
        };
        let database = if exists(&db)? {
            Some(super::layout::file_id(&db)?)
        } else {
            None
        };
        Ok(Self {
            root,
            database,
            maintenance,
        })
    }
}

fn original(gate: &Gate) -> Result<Identity, Error> {
    let path = &gate.legacy;
    let db = path.join("pageloop.db");
    if exists(path)? {
        // 只有全新目录或确实有旧库的旧布局才允许执行既有的建库和迁移流程。
        if exists(&db)? {
            super::layout::file_id(&db)?;
            if db.metadata()?.len() == 0
                || exists(&path.join("pageloop.db-wal"))?
                || exists(&path.join("pageloop.db-shm"))?
            {
                return Err(Error::RecoveryRequired);
            }
        } else if crate::storage::disk::Directory::open_root(path)?.has_entries()? {
            return Err(Error::RecoveryRequired);
        }
    }
    if exists(&db)? {
        // 只有受支持的旧结构进入迁移。v2 缺少配套目录或无法读取时不补建。
        let conn = Connection::open_with_flags(
            &db,
            OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NOFOLLOW,
        )?;
        conn.execute_batch(
            "PRAGMA trusted_schema=OFF; PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL;",
        )?;
        match migration::version(&conn).map_err(|_| Error::RecoveryRequired)? {
            crate::storage::SCHEMA_VERSION => {
                let disk = Disk::existing(path).map_err(|_| Error::RecoveryRequired)?;
                check_database(&conn, &disk).map_err(|_| Error::RecoveryRequired)?;
                let generation = generation(&conn).map_err(|_| Error::RecoveryRequired)?;
                return Identity::read(path, generation);
            }
            1 => {}
            0 if conn
                .prepare(
                    "SELECT 1 FROM sqlite_schema WHERE type='table' AND name='reader_session'",
                )?
                .exists([])? => {}
            _ => return Err(Error::RecoveryRequired),
        }
    }
    let storage = Storage::open(path).map_err(|_| Error::RecoveryRequired)?;
    let library = storage
        .load_library()
        .map_err(|_| Error::RecoveryRequired)?;
    Identity::read(path, library.generation)
}

pub(super) fn access(path: &Path, maintenance: bool) -> Result<Control, Error> {
    let (gate, fresh) = Gate::acquire(path, maintenance)?;
    if fresh {
        Control::init(&gate, &Enrollment::read(&gate, maintenance)?)?;
    }
    let mut control = Control::read(gate)?;
    if control.enrollment.is_none() && !control.gate.needs_binding() {
        return Ok(control);
    }
    if !maintenance && !fresh && !control.gate.needs_binding() {
        drop(control);
        let (gate, created) = Gate::acquire(path, true)?;
        if created {
            return Err(Error::RecoveryRequired);
        }
        control = Control::read(gate)?;
    }
    if let Some(initial) = &control.enrollment {
        if *initial != Enrollment::read(&control.gate, initial.maintenance)? {
            return Err(Error::RecoveryRequired);
        }
        if control.gate.needs_binding() && initial.database.is_some() {
            control.exclude_legacy()?;
        }
        let first = if maintenance || initial.maintenance {
            let target = Binding::observe(&control.gate, None, None)?;
            target
                .point
                .map(|point| Identity::read(&control.gate.legacy, point.generation))
                .transpose()?
        } else {
            Some(original(&control.gate)?)
        };
        if let Some(id) = &first
            && (initial.root.as_ref().is_some_and(|root| root != &id.root)
                || initial
                    .database
                    .as_ref()
                    .is_some_and(|db| db != &id.database))
        {
            return Err(Error::RecoveryRequired);
        }
        control.register(first)?;
    }
    control.gate.bind_location()?;
    if maintenance {
        return Ok(control);
    }
    // 首次接管完成后按普通实例的共享协议重新选择，不沿用独占区内的选择。
    drop(control);
    let (gate, fresh) = Gate::acquire(path, false)?;
    if fresh || gate.needs_binding() {
        return Err(Error::RecoveryRequired);
    }
    Control::read(gate)
}

fn open(path: &Path) -> Result<Storage, Error> {
    let control = access(path, false)?;
    let path = control.path()?;
    let identity = control.identity.ok_or(Error::RecoveryRequired)?;
    if let Some(seal) = &control.pending {
        seal.verify(&control.gate.libraries)?;
    }
    if Identity::read(&path, identity.generation.clone())? != identity {
        return Err(Error::RecoveryRequired);
    }
    let disk = Disk::existing(&path).map_err(|_| Error::RecoveryRequired)?;
    let conn = Connection::open_with_flags(
        disk.database(),
        OpenFlags::SQLITE_OPEN_READ_WRITE | OpenFlags::SQLITE_OPEN_NOFOLLOW,
    )?;
    conn.busy_timeout(std::time::Duration::from_secs(3))?;
    conn.execute_batch(
        "PRAGMA foreign_keys=ON; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;",
    )?;
    check_database(&conn, &disk).map_err(|_| Error::RecoveryRequired)?;
    migration::check_version(&conn).map_err(|_| Error::RecoveryRequired)?;
    let lease = Lease {
        gate: control.gate,
        identity,
        receipt: control.current,
        acknowledged: AtomicBool::new(control.pending.is_none()),
    };
    lease.check(&conn)?;
    Ok(Storage {
        disk,
        conn: Mutex::new(conn),
        managed: Some(lease),
    })
}

impl Storage {
    pub(crate) fn managed(path: &Path) -> Result<Self, String> {
        open(path).map_err(|error| {
            match error {
                Error::Busy => "资料库正在维护或被占用，请关闭其他实例后重试。",
                Error::NoSpace => "磁盘空间不足，请释放空间后重试。",
                Error::Permission => "无法核对资料目录权限，请检查后重试。",
                Error::LocationConflict => {
                    "无法确认新旧资料库的位置，已停止写入。请退出所有版本，保留新旧目录，核对资料库绑定后重试。"
                }
                _ => {
                    "无法确认活动资料库，已停止写入。请保留所有目录，重试或进入恢复维护检查和回退。"
                }
            }
            .to_owned()
        })
    }

    pub(crate) fn pending_recovery(&self) -> Option<Receipt> {
        let lease = self.managed.as_ref()?;
        if lease.writable() {
            return None;
        }
        lease.receipt.clone()
    }

    pub(crate) fn acknowledge_recovery(&self, id: &str, generation: &str) -> Result<(), Error> {
        let lease = self.managed.as_ref().ok_or(Error::Permission)?;
        let receipt = lease
            .receipt
            .as_ref()
            .filter(|r| r.operation_id == id && r.generation == generation)
            .ok_or(Error::Conflict)?;
        let conn = self.connection().map_err(|_| Error::Conflict)?;
        control::acknowledge(&lease.gate, receipt)?;
        lease.check(&conn)?;
        lease.acknowledged.store(true, Ordering::Release);
        Ok(())
    }
}
