//! 与导出共用主窗口任务锁，选择器返回后仅保留一次性文件授权。
//! 只有首次准备可创建候选，封存后仅能复核或释放。
use std::fs::File;
use std::io::{Read, Seek};
use std::path::{Path, PathBuf};
use std::time::{Instant, SystemTime};

use base64::prelude::{BASE64_STANDARD, Engine};
use sha2::{Digest, Sha256};

use super::{BackupReader, Backups, Error, Phase, RestoreTrial, Storage, Target, target};
#[cfg(unix)]
use crate::storage::unix_files::same_file;
use crate::storage::{
    backup::{MAX_ARCHIVE_BYTES, check_time},
    restore::Preview,
};
#[cfg(windows)]
use crate::windows_files::same_file;

pub(in crate::storage) struct Input {
    directory: Target,
    name: String,
    file: File,
    bytes: u64,
    modified: SystemTime,
}

impl Input {
    pub(in crate::storage) fn open(
        storage: &impl super::Boundary,
        path: &Path,
    ) -> Result<Self, Error> {
        let dir = path.parent().ok_or(Error::Permission)?;
        let name = path
            .file_name()
            .and_then(|name| name.to_str())
            .ok_or(Error::Permission)?;
        let directory = Target::open(storage, dir)?;
        let file = directory.open_file(name)?;
        let meta = file.metadata()?;
        let bytes = meta.len();
        if bytes > MAX_ARCHIVE_BYTES {
            return Err(Error::Limit);
        }
        let input = Self {
            directory,
            name: name.into(),
            file,
            bytes,
            modified: meta.modified()?,
        };
        input.validate(storage)?;
        Ok(input)
    }

    pub(in crate::storage) fn validate(&self, storage: &impl super::Boundary) -> Result<(), Error> {
        self.directory.validate(storage)?;
        let current = self
            .directory
            .open_file(&self.name)
            .map_err(|_| Error::Conflict)?;
        let meta = current.metadata()?;
        if !same_file(&self.file, &current)?
            || meta.len() != self.bytes
            || meta.modified()? != self.modified
        {
            return Err(Error::Conflict);
        }
        Ok(())
    }

    pub(in crate::storage) fn capture(
        &mut self,
        storage: &impl super::Boundary,
    ) -> Result<BackupReader, Error> {
        self.validate(storage)?;
        let temp = std::env::temp_dir();
        target::capacity(&temp, self.bytes)?;
        let reader = BackupReader::open((&self.file).take(self.bytes))?;
        self.validate(storage)?;
        Ok(reader)
    }

    // 只用授权时固定的原句柄确认源未变化，绝不以它替换已核验的副本。
    pub(in crate::storage) fn verify(
        &mut self,
        storage: &impl super::Boundary,
        digest: &str,
    ) -> Result<(), Error> {
        self.validate(storage)?;
        let start = Instant::now();
        self.file.rewind()?;
        let mut input = (&self.file).take(self.bytes);
        let mut hash = Sha256::new();
        let mut buffer = [0; 64 * 1024];
        while input.limit() != 0 {
            check_time(start)?;
            let count = input.read(&mut buffer)?;
            if count == 0 {
                return Err(Error::Conflict);
            }
            hash.update(&buffer[..count]);
        }
        if format!("{:x}", hash.finalize()) != digest {
            return Err(Error::Conflict);
        }
        self.validate(storage)
    }
}

enum State {
    Selected,
    Reading(RestoreTrial),
    Sealed(RestoreTrial),
}

pub(super) struct Session {
    id: String,
    input: Input,
    state: State,
}

impl Session {
    fn prepare(&mut self, storage: &Storage) -> Result<Preview, Error> {
        if let State::Reading(trial) | State::Sealed(trial) = &self.state {
            self.input.verify(storage, trial.sha256())?;
            trial.verify_files()?;
            return trial.preview(storage);
        }
        let parent = Target::scratch(storage)?;
        let mut reader = self.input.capture(storage)?;
        let trial = RestoreTrial::desktop(parent, &mut reader, Some(storage))?;
        self.input.verify(storage, trial.sha256())?;
        let preview = trial.preview(storage)?;
        self.state = State::Reading(trial);
        Ok(preview)
    }

    fn reading(&mut self) -> Result<&mut RestoreTrial, Error> {
        match &mut self.state {
            State::Reading(trial) => Ok(trial),
            _ => Err(Error::Invalid),
        }
    }

    fn seal(&mut self, storage: &Storage, digest: &str) -> Result<Preview, Error> {
        let trial = match std::mem::replace(&mut self.state, State::Selected) {
            State::Reading(trial) | State::Sealed(trial) => trial,
            State::Selected => return Err(Error::Invalid),
        };
        if trial.sha256() != digest {
            return Err(Error::Conflict);
        }
        self.input.verify(storage, digest)?;
        trial.verify()?;
        let preview = trial.preview(storage)?;
        self.input.validate(storage)?;
        self.state = State::Sealed(trial);
        Ok(preview)
    }
}

impl Backups {
    pub(crate) fn choose_restore(
        &self,
        storage: &Storage,
        pick: impl FnOnce() -> Option<PathBuf>,
    ) -> Result<Option<String>, Error> {
        self.pick(pick, |id, path| {
            let session = Session {
                id: id.clone(),
                input: Input::open(storage, &path)?,
                state: State::Selected,
            };
            Ok((Phase::Restore(Box::new(session)), id))
        })
    }

    fn restore<T>(
        &self,
        id: &str,
        work: impl FnOnce(&mut Session) -> Result<T, Error>,
    ) -> Result<T, Error> {
        let mut phase = self.phase()?;
        let Phase::Restore(session) = &mut *phase else {
            return Err(Error::Invalid);
        };
        if session.id != id {
            return Err(Error::Invalid);
        }
        let result = work(session);
        if result.is_err() {
            // 失效的候选绝不在原授权下重建。释放确认可以安全重放。
            *phase = Phase::Idle;
        }
        result
    }

    pub(crate) fn prepare_restore(&self, storage: &Storage, id: &str) -> Result<Preview, Error> {
        self.restore(id, |session| session.prepare(storage))
    }

    pub(crate) fn load_restore(&self, id: &str) -> Result<serde_json::Value, Error> {
        self.restore(id, |session| Ok(session.reading()?.library()?))
    }

    pub(crate) fn read_restore_asset(&self, id: &str, digest: &str) -> Result<String, Error> {
        self.restore(id, |session| {
            Ok(BASE64_STANDARD.encode(session.reading()?.asset(digest)?))
        })
    }

    pub(crate) fn finish_restore(
        &self,
        storage: &Storage,
        id: &str,
        digest: &str,
    ) -> Result<Preview, Error> {
        self.restore(id, |session| session.seal(storage, digest))
    }

    pub(crate) fn cancel_restore(&self, id: &str) -> Result<(), Error> {
        let mut phase = self.0.lock().map_err(|_| Error::Io)?;
        match &*phase {
            Phase::Idle => Ok(()),
            Phase::Restore(session) if session.id == id => {
                *phase = Phase::Idle;
                Ok(())
            }
            _ => Err(Error::Invalid),
        }
    }
}
