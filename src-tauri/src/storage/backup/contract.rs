//! v1 清单与资料记录。数据库、备份容器和业务协议分别检查版本。
use std::collections::{HashMap, HashSet};

use serde::{
    Deserialize, Serialize,
    de::{DeserializeOwned, IgnoredAny},
};
use time::{OffsetDateTime, UtcOffset, format_description::well_known::Rfc3339};

use super::super::{
    Library, MAX_SAFE_INTEGER, StoredMaterial, assets::valid_digest, is_blank, valid_uuid_v4,
};
use super::{BackupError, MAX_ARCHIVE_BYTES, MAX_ENTRIES, MAX_OBJECT_BYTES};
use BackupError::{InvalidLibrary, InvalidManifest, LimitExceeded, UnsupportedVersion};

pub(super) const MAX_MANIFEST_BYTES: u64 = 512 * 1024;
pub(super) const MAX_LIBRARY_BYTES: u64 = 8 * 1024 * 1024;
pub(super) const MAX_MATERIALS: usize = 2048;
const MAX_DEPTH: usize = 32;
const MAX_JSON_ITEMS: usize = 131_072;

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

// 在分配结构体和映射前限制容器深度与成员量。字符串中的逗号和括号不计入。
fn check_budget(bytes: &[u8]) -> Result<(), BackupError> {
    let mut depth = 0_usize;
    let mut items = 0;
    let mut string = false;
    let mut escaped = false;
    for byte in bytes {
        match byte {
            _ if escaped => escaped = false,
            b'\\' if string => escaped = true,
            b'"' => string = !string,
            _ if string => {}
            b'{' | b'[' => {
                depth += 1;
                items += 1;
            }
            b'}' | b']' => depth = depth.saturating_sub(1),
            b',' => items += 1,
            _ => {}
        }
        if depth > MAX_DEPTH || items > MAX_JSON_ITEMS {
            return Err(LimitExceeded);
        }
    }
    Ok(())
}

// JSON.parse 会合并同名字段。这里仅约束 v1 题库的字段名和选项键，
// 题型、答案、摘录和小节关系仍由正式导入解析器按原件判断。
pub(super) fn check_quiz(bytes: &[u8]) -> Result<(), BackupError> {
    #[derive(Deserialize)]
    #[serde(deny_unknown_fields)]
    struct Quiz {
        questions: Vec<Question>,
    }

    #[derive(Deserialize)]
    #[serde(deny_unknown_fields)]
    struct Question {
        #[serde(rename = "section")]
        _section: IgnoredAny,
        #[serde(rename = "prompt")]
        _prompt: IgnoredAny,
        #[serde(default, rename = "type")]
        _kind: IgnoredAny,
        #[serde(default, rename = "quote")]
        _quote: IgnoredAny,
        #[serde(default, rename = "answer")]
        _answer: IgnoredAny,
        #[serde(default, rename = "referenceAnswer")]
        _reference: IgnoredAny,
        #[serde(default, rename = "labels")]
        _labels: IgnoredAny,
        #[serde(default, rename = "explanation")]
        _explanation: IgnoredAny,
        #[serde(
            default,
            rename = "options",
            with = "serde_with::rust::maps_duplicate_key_is_error"
        )]
        _options: HashMap<String, IgnoredAny>,
    }

    let bytes = bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(bytes);
    check_budget(bytes)?;
    let quiz: Quiz = serde_json::from_slice(bytes).map_err(|_| InvalidLibrary)?;
    if quiz.questions.is_empty() {
        return Err(InvalidLibrary);
    }
    Ok(())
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
                if source.file_name.contains(['/', '\\', ':'])
                    || source.file_name.chars().any(char::is_control)
                {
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
