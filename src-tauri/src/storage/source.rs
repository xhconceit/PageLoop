//! 原件格式约束。保存新引用和读取备份必须对同一批字节做出相同判断。
use serde::{
    Deserialize, Deserializer,
    de::{IgnoredAny, MapAccess, Visitor, value::MapAccessDeserializer},
};
use std::{collections::HashMap, fmt, marker::PhantomData};
use thiserror::Error;

pub(super) const MAX_OBJECT_BYTES: u64 = 128 * 1024 * 1024;
const MAX_DEPTH: usize = 32;
const MAX_JSON_ITEMS: usize = 131_072;

#[derive(Debug, Error)]
pub(super) enum SourceError {
    #[error("题库 JSON 字段或结构无效，请检查重复键、未知字段及选项后重新导入。")]
    InvalidQuiz,
    #[error("题库文件大小或 JSON 结构超过备份上限，请拆分后重新导入。")]
    Limit,
}

pub(super) fn valid_name(name: &str) -> bool {
    !name.contains(['/', '\\', ':']) && !name.chars().any(char::is_control)
}

// 在分配结构体和映射前限制容器深度与成员量。字符串中的逗号和括号不计入。
pub(super) fn check_budget(bytes: &[u8]) -> Result<(), SourceError> {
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
            return Err(SourceError::Limit);
        }
    }
    Ok(())
}

// Serde 的命名结构体默认也能从位置数组读取。只接受对象，同时保留重复键供派生实现检查。
struct Object<T>(T);

impl<'de, T: Deserialize<'de>> Deserialize<'de> for Object<T> {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        struct Fields<T>(PhantomData<T>);

        impl<'de, T: Deserialize<'de>> Visitor<'de> for Fields<T> {
            type Value = Object<T>;

            fn expecting(&self, formatter: &mut fmt::Formatter<'_>) -> fmt::Result {
                formatter.write_str("JSON object")
            }

            fn visit_map<M: MapAccess<'de>>(self, map: M) -> Result<Self::Value, M::Error> {
                T::deserialize(MapAccessDeserializer::new(map)).map(Object)
            }
        }

        deserializer.deserialize_map(Fields(PhantomData))
    }
}

// 新题库引用和整库备份共用同一份原文校验。题型、答案和小节关系由前端正式解析器核对。
pub(super) fn check_quiz(bytes: &[u8]) -> Result<(), SourceError> {
    #[derive(Deserialize)]
    #[serde(deny_unknown_fields)]
    struct Quiz {
        questions: Vec<Object<Question>>,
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

    if u64::try_from(bytes.len()).map_err(|_| SourceError::Limit)? > MAX_OBJECT_BYTES {
        return Err(SourceError::Limit);
    }
    let bytes = bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(bytes);
    check_budget(bytes)?;
    // IgnoredAny 跳过的字符串也必须能作为 UTF-8 原文打开。
    let text = str::from_utf8(bytes).map_err(|_| SourceError::InvalidQuiz)?;
    let Object(quiz): Object<Quiz> =
        serde_json::from_str(text).map_err(|_| SourceError::InvalidQuiz)?;
    if quiz.questions.is_empty() {
        return Err(SourceError::InvalidQuiz);
    }
    Ok(())
}
