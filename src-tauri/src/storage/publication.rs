//! 主窗口的单次导出授权。调用方在阻塞任务中操作，任何锁、事务都不跨越前端回调。
mod log;
mod preflight;
pub(super) use preflight::Input;
pub(super) use target::Boundary;
#[cfg(test)]
mod race_tests;
mod target;
#[cfg(test)]
mod tests;

use std::io;
use std::path::PathBuf;
use std::sync::{Mutex, MutexGuard};

use super::restore::RestoreTrial;
use super::{
    Storage, assets,
    backup::{BackupError, BackupReader, Export, ExportError},
    valid_uuid_v4,
};
use base64::prelude::{BASE64_STANDARD, Engine};
use serde::{Deserialize, Serialize};
use target::Target;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub(crate) enum Error {
    Busy,
    Conflict,
    Exists,
    NoSpace,
    Permission,
    Unsupported,
    Invalid,
    Limit,
    Io,
    Pending,
    Uncertain,
    RecoveryRequired,
    LocationConflict,
    UpgradeRequired,
}

impl From<io::Error> for Error {
    fn from(error: io::Error) -> Self {
        match error.kind() {
            io::ErrorKind::StorageFull | io::ErrorKind::QuotaExceeded => Self::NoSpace,
            io::ErrorKind::AlreadyExists => Self::Exists,
            io::ErrorKind::PermissionDenied | io::ErrorKind::ReadOnlyFilesystem => Self::Permission,
            io::ErrorKind::TimedOut => Self::Limit,
            _ => Self::Io,
        }
    }
}

impl From<rusqlite::Error> for Error {
    fn from(error: rusqlite::Error) -> Self {
        use rusqlite::ErrorCode;
        match error.sqlite_error_code() {
            Some(ErrorCode::DiskFull) => Self::NoSpace,
            Some(ErrorCode::DatabaseBusy | ErrorCode::DatabaseLocked) => Self::Busy,
            Some(ErrorCode::ReadOnly | ErrorCode::PermissionDenied) => Self::Permission,
            _ => Self::Io,
        }
    }
}

impl From<ExportError> for Error {
    fn from(e: ExportError) -> Self {
        match e {
            ExportError::Busy => Self::Busy,
            ExportError::Permission => Self::Permission,
            ExportError::Conflict => Self::Conflict,
            ExportError::Limit => Self::Limit,
            ExportError::NoSpace => Self::NoSpace,
            ExportError::Invalid => Self::Invalid,
            ExportError::Io => Self::Io,
        }
    }
}

impl From<BackupError> for Error {
    fn from(e: BackupError) -> Self {
        match e {
            BackupError::NoSpace => Self::NoSpace,
            BackupError::UnsupportedVersion => Self::Unsupported,
            BackupError::Permission => Self::Permission,
            BackupError::LimitExceeded => Self::Limit,
            BackupError::Io => Self::Io,
            _ => Self::Invalid,
        }
    }
}

fn new_id() -> Result<String, Error> {
    super::new_uuid_v4().map_err(|_| Error::Io)
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct Receipt {
    backup_id: String,
    created_at: String,
    source_generation: String,
    source_revision: i64,
    material_count: usize,
    object_count: usize,
    total_bytes: u64,
    sha256: String,
    #[serde(default)]
    file_name: String,
}

impl Receipt {
    fn valid(&self) -> bool {
        valid_uuid_v4(&self.backup_id)
            && valid_uuid_v4(&self.source_generation)
            && self.file_name == format!("PageLoop-{}.zip", self.backup_id)
            && assets::valid_digest(&self.sha256)
            && (0..=super::MAX_SAFE_INTEGER).contains(&self.source_revision)
    }
}

#[derive(Debug, Serialize)]
#[serde(untagged)]
pub(crate) enum Choice {
    Operation(String),
    Recovered(Receipt),
}

struct Preview {
    receipt: Receipt,
    reader: BackupReader,
    size: u64,
    trial: RestoreTrial,
}

impl Preview {
    fn build(
        storage: &Storage,
        target: &Target,
        backup_id: &str,
        export: Export,
    ) -> Result<Self, Error> {
        let size = export.size();
        let file_name = format!("PageLoop-{backup_id}.zip");
        target.check(storage, &file_name, size)?;
        let mut reader = export.into_reader()?;
        let mut receipt: Receipt = serde_json::from_value(
            serde_json::to_value(reader.summary()).map_err(|_| Error::Invalid)?,
        )
        .map_err(|_| Error::Invalid)?;
        receipt.file_name = file_name;
        if receipt.backup_id != backup_id || !receipt.valid() {
            return Err(Error::Invalid);
        }
        let trial = RestoreTrial::desktop(Target::scratch(storage)?, &mut reader, None)?;
        Ok(Self {
            receipt,
            reader,
            size,
            trial,
        })
    }

    fn stage(&mut self, storage: &Storage, target: &Target) -> Result<target::Pending, Error> {
        self.trial.verify()?;
        let mut pending = target.create(storage, &self.receipt.file_name, self.size)?;
        if self.reader.copy_archive(&mut pending.file)? != self.size {
            return Err(Error::Invalid);
        }
        pending.file.sync_all()?;
        // 从目标卷另开句柄逐字节计算摘要，与通过结构检查、来源对账及业务试读的成品绑定。
        target.verify_temp(storage, &pending, &self.receipt)?;
        Ok(pending)
    }
}

struct Authorization {
    id: String,
    target: Target,
}

#[derive(Default)]
enum Phase {
    #[default]
    Idle,
    Choosing(String),
    Selected(Authorization),
    Ready(Authorization, Box<Preview>),
    Checking(Authorization),
    Restore(Box<preflight::Session>),
}

#[derive(Default)]
pub(crate) struct Backups(Mutex<Phase>);

impl Backups {
    fn phase(&self) -> Result<MutexGuard<'_, Phase>, Error> {
        self.0.try_lock().map_err(|_| Error::Busy)
    }

    pub(crate) fn require_idle(&self) -> Result<(), String> {
        if self
            .phase()
            .is_ok_and(|state| matches!(*state, Phase::Idle))
        {
            Ok(())
        } else {
            Err("请先完成或取消备份或恢复预检，再关闭或刷新。".into())
        }
    }

    // WebView 进程异常退出后，下一次初始化撤销旧的临时授权。已提交的日志保留在数据库中。
    pub(crate) fn reset_session(&self) -> Result<(), String> {
        let mut phase = self.phase().map_err(|_| "请等待上次备份任务结束后重试。")?;
        *phase = Phase::Idle;
        Ok(())
    }

    fn pick<T>(
        &self,
        pick: impl FnOnce() -> Option<PathBuf>,
        selected: impl FnOnce(String, PathBuf) -> Result<(Phase, T), Error>,
    ) -> Result<Option<T>, Error> {
        let id = new_id()?;
        {
            let mut phase = self.phase()?;
            if !matches!(*phase, Phase::Idle) {
                return Err(Error::Busy);
            }
            *phase = Phase::Choosing(id.clone());
        }
        let path = pick();
        let mut phase = self.0.lock().map_err(|_| Error::Io)?;
        if !matches!(&*phase, Phase::Choosing(active) if active==&id) {
            return Err(Error::Conflict);
        }
        *phase = Phase::Idle;
        let Some(path) = path else { return Ok(None) };
        let (next, result) = selected(id, path)?;
        *phase = next;
        Ok(Some(result))
    }

    pub(crate) fn choose(
        &self,
        storage: &Storage,
        pick: impl FnOnce() -> Option<PathBuf>,
    ) -> Result<Option<Choice>, Error> {
        self.pick(pick, |id, path| {
            let target = Target::open(storage, &path)?;
            if let Some(receipt) = log::reconcile(storage, &target, None)? {
                return Ok((Phase::Idle, Choice::Recovered(receipt)));
            }
            Ok((
                Phase::Selected(Authorization {
                    id: id.clone(),
                    target,
                }),
                Choice::Operation(id),
            ))
        })
    }

    pub(crate) fn prepare(
        &self,
        storage: &Storage,
        operation: &str,
        generation: &str,
        revision: i64,
    ) -> Result<Receipt, Error> {
        let mut phase = self.phase()?;
        match &*phase {
            Phase::Ready(auth, p) if auth.id == operation => {
                if generation != p.receipt.source_generation
                    || revision != p.receipt.source_revision
                {
                    return Err(Error::Conflict);
                }
                return Ok(p.receipt.clone());
            }
            Phase::Selected(auth) if auth.id == operation => {}
            _ => return Err(Error::Invalid),
        }
        let Phase::Selected(auth) = std::mem::take(&mut *phase) else {
            return Err(Error::Invalid);
        };
        let id = new_id()?;
        let export = storage.capture(generation, revision, &id)?;
        let preview = Preview::build(storage, &auth.target, &id, export)?;
        let receipt = preview.receipt.clone();
        *phase = Phase::Ready(auth, Box::new(preview));
        Ok(receipt)
    }

    fn trial<T>(
        &self,
        id: &str,
        work: impl FnOnce(&mut Preview) -> Result<T, Error>,
    ) -> Result<T, Error> {
        let mut phase = self.phase()?;
        match &mut *phase {
            Phase::Ready(auth, preview) if auth.id == id => work(preview),
            _ => Err(Error::Invalid),
        }
    }

    pub(crate) fn library(&self, id: &str) -> Result<serde_json::Value, Error> {
        self.trial(id, |preview| {
            preview.trial.export_library(preview.reader.candidate())
        })
    }

    pub(crate) fn asset(&self, id: &str, digest: &str) -> Result<String, Error> {
        self.trial(id, |preview| {
            Ok(BASE64_STANDARD.encode(preview.trial.asset(digest)?))
        })
    }

    pub(crate) fn publish(&self, storage: &Storage, id: &str) -> Result<Receipt, Error> {
        let mut phase = self.phase()?;
        match &*phase {
            Phase::Idle => return log::result(storage, id),
            Phase::Checking(auth) if auth.id == id => {
                let result = log::reconcile(storage, &auth.target, Some(id));
                *phase = Phase::Idle;
                return result
                    .map_err(|_| Error::Uncertain)?
                    .ok_or(Error::Uncertain);
            }
            Phase::Ready(auth, _) if auth.id == id => {}
            _ => return Err(Error::Invalid),
        }
        let Phase::Ready(auth, mut preview) = std::mem::take(&mut *phase) else {
            return Err(Error::Invalid);
        };
        let temp = preview.stage(storage, &auth.target)?;
        let receipt = preview.receipt;
        log::reserve(storage, id, &auth.target, &temp, &receipt)?;
        let result = log::move_once(storage, id, &auth.target, &temp, &receipt)
            .and_then(|()| {
                auth.target
                    .confirm(storage, &temp.id, &receipt, Some(&temp.file))
                    .map_err(|_| Error::Pending)
            })
            .and_then(|verified| log::complete(storage, id, &auth.target, &verified, &receipt));
        if result == Err(Error::Pending) {
            *phase = Phase::Checking(auth);
        }
        result.map(|()| receipt)
    }

    pub(crate) fn acknowledge(
        &self,
        storage: &Storage,
        backup_id: &str,
        sha256: &str,
    ) -> Result<(), Error> {
        log::acknowledge(storage, backup_id, sha256)
    }

    pub(crate) fn cancel(&self, id: &str) -> Result<(), Error> {
        // 准备超时后等待当前阻塞任务退出，避免迟到的快照重新占住授权。
        let mut phase = self.0.lock().map_err(|_| Error::Io)?;
        match &*phase {
            Phase::Idle => Ok(()),
            Phase::Selected(auth) | Phase::Ready(auth, _) if auth.id == id => {
                *phase = Phase::Idle;
                Ok(())
            }
            Phase::Checking(_) => Err(Error::Pending),
            _ => Err(Error::Invalid),
        }
    }
}
