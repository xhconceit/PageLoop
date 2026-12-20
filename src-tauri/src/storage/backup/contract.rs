//! v1 清单与资料记录。数据库、备份容器和业务协议分别检查版本。
use std::collections::HashSet;

use serde::{Deserialize, Serialize, de::DeserializeOwned};
use time::{OffsetDateTime, UtcOffset, format_description::well_known::Rfc3339};

use super::super::{
    Library, MAX_SAFE_INTEGER, StoredMaterial, assets::valid_digest, is_blank, source,
    valid_uuid_v4,
};
use super::{BackupError, MAX_ARCHIVE_BYTES, MAX_ENTRIES, MAX_OBJECT_BYTES};
use BackupError::{InvalidLibrary, InvalidManifest, LimitExceeded, UnsupportedVersion};

pub(super) const MAX_MANIFEST_BYTES: u64 = 512 * 1024;
pub(super) const MAX_LIBRARY_BYTES: u64 = 8 * 1024 * 1024;
pub(super) const MAX_MATERIALS: usize = 2048;

#[derive(Deserialize, Serialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct Manifest {
    pub(super) format: String,
    pub(super) format_version: u32,
    pub(super) backup_id: String,
    pub(super) created_at: String,
    pub(super) app_version: String,
    pub(super) schema_version: i64,
    pub(super) source_generation: String,
    pub(super) source_revision: i64,
    pub(super) material_count: usize,
    pub(super) object_count: usize,
    pub(super) total_bytes: u64,
    pub(super) library: Entry,
    pub(super) objects: Vec<Entry>,
}

#[derive(Deserialize, Serialize, PartialEq, Eq)]
#[serde(deny_unknown_fields)]
pub(super) struct Entry {
    pub(super) digest: String,
    pub(super) bytes: u64,
}

#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(super) struct Catalog {
    pub(super) version: i64,
    pub(super) next_material_id: i64,
    pub(super) materials: Vec<StoredMaterial>,
}

fn check_budget(bytes: &[u8]) -> Result<(), BackupError> {
    source::check_budget(bytes).map_err(|_| LimitExceeded)
}

fn decode<T: DeserializeOwned + Serialize>(
    bytes: &[u8],
    invalid: BackupError,
) -> Result<T, BackupError> {
    check_budget(bytes)?;
    // 先强类型解析，避免 Value 合并重复键。再核对 JSON 形状，拒绝 Serde 也能读入结构体的位置数组。
    let Ok(value) = serde_json::from_slice::<T>(bytes) else {
        return Err(invalid);
    };
    let Ok(raw) = serde_json::from_slice::<serde_json::Value>(bytes) else {
        return Err(invalid);
    };
    if serde_json::to_value(&value).is_ok_and(|encoded| encoded == raw) {
        Ok(value)
    } else {
        Err(invalid)
    }
}

impl Manifest {
    pub(super) fn parse(bytes: &[u8]) -> Result<Self, BackupError> {
        let manifest: Self = decode(bytes, InvalidManifest)?;
        if manifest.format != "pageloop-backup" {
            return Err(InvalidManifest);
        }
        if manifest.format_version != 1 || !matches!(manifest.schema_version, 1 | 2) {
            return Err(UnsupportedVersion);
        }
        let time =
            OffsetDateTime::parse(&manifest.created_at, &Rfc3339).map_err(|_| InvalidManifest)?;
        if time.offset() != UtcOffset::UTC
            || manifest.created_at.ends_with("-00:00")
            || !valid_uuid_v4(&manifest.backup_id)
            || !valid_uuid_v4(&manifest.source_generation)
            || manifest
                .source_generation
                .eq_ignore_ascii_case(&manifest.backup_id)
            || is_blank(&manifest.app_version)
            || manifest.app_version.len() > 128
            || manifest.app_version.chars().any(char::is_control)
            || !(0..=MAX_SAFE_INTEGER).contains(&manifest.source_revision)
        {
            return Err(InvalidManifest);
        }
        manifest.check_sizes()?;
        Ok(manifest)
    }

    fn check_sizes(&self) -> Result<(), BackupError> {
        if self.material_count > MAX_MATERIALS
            || self.object_count > MAX_ENTRIES - 3
            || self.library.bytes > MAX_LIBRARY_BYTES
            || self.total_bytes > MAX_ARCHIVE_BYTES
        {
            return Err(LimitExceeded);
        }
        if self.object_count != self.objects.len()
            || self.library.bytes == 0
            || !valid_digest(&self.library.digest)
        {
            return Err(InvalidManifest);
        }
        let mut previous = "";
        let mut total = self.library.bytes;
        for entry in &self.objects {
            if entry.bytes > MAX_OBJECT_BYTES {
                return Err(LimitExceeded);
            }
            if entry.bytes == 0 || !valid_digest(&entry.digest) || entry.digest.as_str() <= previous
            {
                return Err(InvalidManifest);
            }
            total = total.checked_add(entry.bytes).ok_or(LimitExceeded)?;
            previous = &entry.digest;
        }
        if total != self.total_bytes {
            return Err(InvalidManifest);
        }
        Ok(())
    }

    pub(super) fn catalog(&self, bytes: &[u8]) -> Result<Library, BackupError> {
        let catalog: Catalog = decode(bytes, InvalidLibrary)?;
        if catalog.version != 1 {
            return Err(UnsupportedVersion);
        }
        if !(1..=MAX_SAFE_INTEGER).contains(&catalog.next_material_id)
            || self.material_count != catalog.materials.len()
        {
            return Err(InvalidLibrary);
        }
        let mut ids = HashSet::new();
        let mut references = HashSet::new();
        let mut referenced_bytes = 0_u64;
        for record in &catalog.materials {
            if !record.progress.supported() {
                return Err(UnsupportedVersion);
            }
            record
                .validate(catalog.next_material_id)
                .map_err(|_| InvalidLibrary)?;
            if !ids.insert(record.id) {
                return Err(InvalidLibrary);
            }
            for source in std::iter::once(&record.book).chain(&record.quiz) {
                if !source::valid_name(&source.file_name) {
                    return Err(InvalidLibrary);
                }
                let entry = self.object(&source.digest).ok_or(InvalidLibrary)?;
                referenced_bytes = referenced_bytes
                    .checked_add(entry.bytes)
                    .ok_or(LimitExceeded)?;
                if referenced_bytes > MAX_ARCHIVE_BYTES {
                    return Err(LimitExceeded);
                }
                references.insert(&source.digest);
            }
        }
        if references.len() != self.objects.len() {
            return Err(InvalidLibrary);
        }
        Ok(Library {
            version: catalog.version,
            generation: self.source_generation.clone(),
            revision: self.source_revision,
            next_material_id: catalog.next_material_id,
            materials: catalog.materials,
        })
    }

    pub(super) fn object(&self, digest: &str) -> Option<&Entry> {
        let index = self
            .objects
            .binary_search_by(|item| item.digest.as_str().cmp(digest))
            .ok()?;
        self.objects.get(index)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn depth_and_member_limits_exclude_escaped_and_quoted_characters() {
        let nested = |depth| {
            format!(
                r#"{}"[[[\",{{,]\\\"}}"{}"#,
                "[".repeat(depth),
                "]".repeat(depth)
            )
        };
        assert_eq!(check_budget(nested(32).as_bytes()), Ok(()));
        assert_eq!(check_budget(nested(33).as_bytes()), Err(LimitExceeded));
        let members = |n| format!("[{}0]", "0,".repeat(n));
        assert_eq!(check_budget(members(131_071).as_bytes()), Ok(()));
        assert_eq!(
            check_budget(members(131_072).as_bytes()),
            Err(LimitExceeded)
        );
    }
}
