//! 升级只绑定已经登记的控制库，不搬迁或复制原库、维护锁、回退库。
//! 绑定文件不提供路径。每次都从宿主目录推导两个固定位置并核对控制库身份。
use std::fs::File;
use std::io::{ErrorKind, Read, Write};
use std::path::{Path, PathBuf};

use super::Error;
use super::layout::{exists, file_id};
use crate::app_identity::{IDENTIFIER, LEGACY_IDENTIFIER};
#[cfg(unix)]
use crate::storage::unix_files::same_file;
use crate::storage::{disk::Directory, new_uuid_v4};
#[cfg(windows)]
use crate::windows_files::same_file;

const BINDING: &str = "library.location";
const CONFLICT: Error = Error::LocationConflict;

pub(super) struct Location {
    home: PathBuf,
    dir: Directory,
    scope: Scope,
    binding: Option<File>,
}

enum Scope {
    Local,
    Legacy,
    Unregistered { root: String, database: String },
}

// WebView 和其他使用默认标识的应用也可能已创建目录。只认资料库及其维护文件。
fn scope(parent: &Path) -> Result<Scope, Error> {
    let root = parent.join(LEGACY_IDENTIFIER);
    let folder = format!(".{LEGACY_IDENTIFIER}.pageloop");
    let control = exists(&parent.join(&folder))?;
    let lock = exists(&parent.join(format!("{folder}.lock")))?;
    if control != lock {
        return Err(CONFLICT);
    }
    if control {
        return Ok(Scope::Legacy);
    }
    if !exists(&root)? {
        return Ok(Scope::Local);
    }
    let directory = Directory::open_root(&root)?;
    if exists(&root.join("pageloop.db"))? {
        return Ok(Scope::Unregistered {
            root: directory.identity()?,
            database: file_id(&root.join("pageloop.db"))?,
        });
    }
    reject_remnants(&root)?;
    Ok(Scope::Local)
}

fn reject_remnants(root: &Path) -> Result<(), Error> {
    for name in [
        "objects",
        "files",
        "recovery",
        "pageloop.db-journal",
        "pageloop.db-wal",
        "pageloop.db-shm",
    ] {
        if exists(&root.join(name))? {
            return Err(CONFLICT);
        }
    }
    Ok(())
}

fn select(home: &Path) -> Result<Scope, Error> {
    let parent = home.parent().ok_or(CONFLICT)?;
    // 直接改名或只拷贝旧库会把数据库留在应用根目录。不能在它旁边另建空库。
    if exists(&home.join("pageloop.db"))?
        || exists(&parent.join(format!(".{IDENTIFIER}.pageloop")))?
        || exists(&parent.join(format!(".{IDENTIFIER}.pageloop.lock")))?
    {
        return Err(CONFLICT);
    }
    reject_remnants(home)?;
    let selected = scope(parent)?;
    let local = exists(&home.join("library"))?
        || exists(&home.join(".library.pageloop"))?
        || exists(&home.join(".library.pageloop.lock"))?;
    if !matches!(selected, Scope::Local) && local {
        return Err(CONFLICT);
    }
    Ok(selected)
}

impl Location {
    pub(super) fn resolve(home: PathBuf, parent: &Directory) -> Result<Self, Error> {
        let dir = match parent.child(IDENTIFIER) {
            Ok(dir) => dir,
            Err(e) if e.kind() == ErrorKind::NotFound => {
                parent.create_child(IDENTIFIER)?;
                parent.sync()?;
                parent.child(IDENTIFIER)?
            }
            Err(e) => return Err(e.into()),
        };
        let scope = select(&home)?;
        let binding = if exists(&home.join(BINDING))? {
            Some(dir.open_file(BINDING).map_err(|_| CONFLICT)?)
        } else {
            None
        };
        Ok(Self {
            home,
            dir,
            scope,
            binding,
        })
    }

    pub(super) fn check_first_registration(&self, maintenance: bool) -> Result<(), Error> {
        if self.binding.is_some() || matches!(self.scope, Scope::Legacy) {
            return Err(CONFLICT);
        }
        // 在维护入口登记未迁移的单书库会把它永久记为损坏。让正常入口首先核验并迁移。
        if maintenance && matches!(self.scope, Scope::Unregistered { .. }) {
            return Err(Error::UpgradeRequired);
        }
        Ok(())
    }

    fn legacy(&self) -> bool {
        !matches!(self.scope, Scope::Local)
    }

    pub(super) fn base(&self) -> PathBuf {
        if self.legacy() {
            self.home.with_file_name(LEGACY_IDENTIFIER)
        } else {
            self.home.join("library")
        }
    }

    pub(super) fn needs_binding(&self) -> bool {
        self.binding.is_none()
    }

    pub(super) fn home_id(&self) -> Result<String, Error> {
        Ok(self.dir.identity()?)
    }

    fn expected(&self, anchor: &str) -> String {
        let scope = if self.legacy() {
            LEGACY_IDENTIFIER
        } else {
            IDENTIFIER
        };
        format!("PageLoop 1\n{scope}\n{anchor}\n")
    }

    pub(super) fn validate(&self, anchor: &str) -> Result<(), Error> {
        if !self.dir.same(&Directory::open_root(&self.home)?)?
            || self.legacy() != matches!(select(&self.home)?, Scope::Legacy)
        {
            return Err(CONFLICT);
        }
        if let Scope::Unregistered { root, database } = &self.scope {
            let original = self.base();
            if *root != Directory::open_root(&original)?.identity()?
                || *database != file_id(&original.join("pageloop.db"))?
            {
                return Err(CONFLICT);
            }
        }
        let Some(binding) = &self.binding else {
            return if exists(&self.home.join(BINDING))? {
                Err(CONFLICT)
            } else {
                Ok(())
            };
        };
        let file = self.dir.open_file(BINDING).map_err(|_| CONFLICT)?;
        let expected = self.expected(anchor);
        let mut bytes = Vec::new();
        let length = u64::try_from(expected.len()).map_err(|_| CONFLICT)?;
        (&file)
            .take(length.saturating_add(1))
            .read_to_end(&mut bytes)?;
        if !same_file(binding, &file)? || bytes != expected.as_bytes() {
            return Err(CONFLICT);
        }
        Ok(())
    }

    // 仅在独占锁内、控制库登记通过后发布。中断留下的临时文件不会成为选择依据。
    pub(super) fn bind(&mut self, anchor: &str) -> Result<(), Error> {
        if !self.needs_binding() {
            return self.validate(anchor);
        }
        let name = format!(".location-{}", new_uuid_v4().map_err(|_| Error::Io)?);
        let mut file = self.dir.create_file(&name)?;
        file.write_all(self.expected(anchor).as_bytes())?;
        file.sync_all()?;
        #[cfg(test)]
        super::checkpoint("before_binding");
        self.validate(anchor)?;
        if !same_file(&file, &self.dir.open_file(&name)?)? {
            return Err(CONFLICT);
        }
        self.dir.move_exclusive(&name, &self.dir, BINDING)?;
        self.dir.sync()?;
        #[cfg(test)]
        super::checkpoint("after_binding");
        self.binding = Some(file);
        self.validate(anchor)
    }
}
