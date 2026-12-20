use super::*;
use legacy::LegacyStorage;
use serde_json::{Value, json};
use std::sync::{Arc, Barrier};
use std::thread;
use tempfile::{TempDir, tempdir};

pub(super) const BOOK: &[u8] = include_bytes!("../../../examples/路由选择入门.txt");
pub(super) const QUIZ: &[u8] = include_bytes!("../../../examples/路由选择入门.json");
const OTHER: &[u8] = include_bytes!("../../../examples/路由选择入门-混合题库.json");

fn open(dir: &TempDir) -> Storage {
    Storage::open(dir.path()).unwrap()
}

pub(super) fn save(storage: &Storage, request: &Value) -> Result<i64, String> {
    let mut payload = request.clone();
    payload["generation"] = json!(current_generation(storage));
    storage.save_library(&SaveRequest::deserialize(&payload).unwrap())
}

fn current_generation(storage: &Storage) -> String {
    generation(&storage.conn.lock().unwrap()).unwrap()
}

fn read(storage: &Storage, digest: &str) -> Result<String, String> {
    storage.read_asset(digest, &current_generation(storage))
}

fn source(file_name: &str, data: &[u8]) -> Value {
    json!({"fileName":file_name, "digest": assets::hash(data)})
}

fn upload(bytes: &[u8]) -> Value {
    json!({"digest":assets::hash(bytes), "base64":BASE64_STANDARD.encode(bytes)})
}

fn material(id: i64) -> Value {
    json!({
        "id":id, "materialName":"路由",
        "book":source("路由.txt", BOOK), "quiz":source("路由.json", QUIZ),
        "progress":{
            "version":1, "selectedSectionIndex":0, "marks":{}, "notes":[],
            "practice": {"pages":{}, "answers":{}}
        }
    })
}

pub(super) fn initial() -> Value {
    json!({
        "version":1, "requestId":"0:8c1ff764-ab85-46b4-8405-79c6fa61be31", "expectedRevision":0, "nextMaterialId":3,
        "order":[2,1], "upserts":[material(1),material(2)], "removedIds":[],
        "assets":[upload(BOOK), upload(QUIZ)]
    })
}

fn edit() -> Value {
    let mut book = material(1);
    book["progress"]["selectedSectionIndex"] = json!(1);
    book["progress"]["practice"]["answers"]["2"] = json!({
        "draft":"", "submitted":"选 /16", "result":"incorrect", "retrying":false
    });
    book["progress"]["notes"] = json!([{"sectionIndex":1,"range":null,"content":"最长前缀"}]);
    json!({
        "version":1,"requestId":"1:8c1ff764-ab85-46b4-8405-79c6fa61be32","expectedRevision":1,"nextMaterialId":3,
        "order":[1,2],"upserts":[book],"removedIds":[],"assets":[]
    })
}

fn remove() -> Value {
    json!({
        "version":1,"requestId":"1:8c1ff764-ab85-46b4-8405-79c6fa61be33","expectedRevision":1,"nextMaterialId":3,
        "order":[1],"upserts":[],"removedIds":[2],"assets":[]
    })
}

fn file_count(dir: &TempDir) -> usize {
    fs::read_dir(dir.path().join("objects")).unwrap().count()
}

#[derive(Deserialize)]
pub(super) struct QuizExample {
    pub(super) name: String,
    pub(super) source: String,
}

#[derive(Deserialize)]
pub(super) struct QuizContract {
    pub(super) valid: Vec<QuizExample>,
    pub(super) invalid: Vec<QuizExample>,
}

pub(super) fn quiz_contract() -> QuizContract {
    serde_json::from_str(include_str!("../../../tests/fixtures/quiz-contract.json")).unwrap()
}

fn with_shared_quiz(bytes: &[u8]) -> Value {
    let mut request = initial();
    request["assets"][1] = upload(bytes);
    request["upserts"][0]["quiz"] = source("甲.json", bytes);
    request["upserts"][1]["quiz"] = source("乙.json", bytes);
    request
}

#[test]
fn quiz_contract_rejects_invalid_uploads_without_committing_a_partial_snapshot() {
    let dir = tempdir().unwrap();
    for case in quiz_contract().invalid {
        let db = open(&dir);
        let result = save(&db, &with_shared_quiz(case.source.as_bytes()));
        assert!(result.unwrap_err().contains("题库"), "{}", case.name);
        drop(db);
        let reopened = open(&dir).load_library().unwrap();
        assert_eq!(reopened.revision, 0);
        assert!(reopened.materials.is_empty());
        assert_eq!(file_count(&dir), 0);
    }
}

#[test]
fn quiz_contract_rejects_invalid_utf8_inside_a_string() {
    let dir = tempdir().unwrap();
    let db = open(&dir);
    let invalid =
        b"{\"questions\":[{\"section\":\"a\",\"prompt\":\"\xff\",\"referenceAnswer\":\"b\"}]}";
    assert!(save(&db, &with_shared_quiz(invalid)).is_err());
    assert_eq!(db.load_library().unwrap().revision, 0);
}

#[test]
fn quiz_contract_allows_progress_on_old_sources_then_repairs_without_losing_answers() {
    let dir = tempdir().unwrap();
    let db = open(&dir);
    assert_eq!(save(&db, &initial()), Ok(1));
    let old = include_str!("../../../examples/路由选择入门.json").replacen(
        '{',
        r#"{"title":"旧题库","#,
        1,
    );
    let digest = assets::hash(old.as_bytes());
    // 模拟升级前已提交的题库。另一份资料仍引用原来的合法题库。
    write_transaction(&mut db.conn.lock().unwrap(), &db.disk, |tx, files| {
        files.add(tx, &digest, old.as_bytes())?;
        tx.execute(
            "UPDATE library_entries SET quiz_digest=?1 WHERE id=1",
            [&digest],
        )
        .map_err(database_error)?;
        Ok(())
    })
    .unwrap();
    let mut progress = edit();
    progress["upserts"][0]["quiz"]["digest"] = json!(digest);
    assert_eq!(save(&db, &progress), Ok(2));
    assert_eq!(save(&db, &progress), Ok(2));
    let generation = current_generation(&db);
    let export = db.capture(&generation, 2, &new_uuid_v4().unwrap()).unwrap();
    assert!(export.into_reader().is_err());

    let mut repair = edit();
    repair["expectedRevision"] = json!(2);
    repair["requestId"] = json!("2:8c1ff764-ab85-46b4-8405-79c6fa61be34");
    assert_eq!(save(&db, &repair), Ok(3));
    drop(db);

    let db = open(&dir);
    let library = db.load_library().unwrap();
    assert_eq!(library.generation, generation);
    assert_eq!(library.revision, 3);
    assert_eq!(
        serde_json::to_value(library.materials).unwrap(),
        json!([edit()["upserts"][0], material(2)])
    );
    assert_eq!(file_count(&dir), 2);
    db.capture(&generation, 3, &new_uuid_v4().unwrap())
        .unwrap()
        .into_reader()
        .unwrap();
}

#[test]
fn quiz_contract_checks_new_references_even_when_an_asset_is_already_registered() {
    let dir = tempdir().unwrap();
    let db = open(&dir);
    assert_eq!(save(&db, &initial()), Ok(1));
    let mut reuse = edit();
    reuse["upserts"][0]["quiz"] = source("复用.json", BOOK);
    assert!(save(&db, &reuse).unwrap_err().contains("题库"));
    let mut bad_name = edit();
    bad_name["upserts"][0]["quiz"]["fileName"] = json!("路径:题库.json");
    assert!(save(&db, &bad_name).is_err());
    drop(db);
    let db = open(&dir);
    assert_eq!(db.load_library().unwrap().revision, 1);
    assert_eq!(save(&db, &edit()), Ok(2));
    assert_eq!(
        read(&db, &assets::hash(QUIZ)).unwrap(),
        BASE64_STANDARD.encode(QUIZ)
    );
}

#[test]
fn quiz_contract_accepts_the_same_bytes_through_restart_export_and_rollback() {
    for case in quiz_contract().valid {
        let dir = tempdir().unwrap();
        let db = open(&dir);
        let generation = current_generation(&db);
        let request = with_shared_quiz(case.source.as_bytes());
        assert_eq!(save(&db, &request), Ok(1), "{}", case.name);
        drop(db);
        let db = open(&dir);
        assert_eq!(save(&db, &request), Ok(1));
        assert_eq!(db.load_library().unwrap().materials.len(), 2);
        let export = db.capture(&generation, 1, &new_uuid_v4().unwrap()).unwrap();
        export.into_reader().unwrap();
        drop(db);
        restore::retained(dir.path(), &generation, 1).unwrap();
    }
}

#[test]
fn restart_keeps_order_and_separate_progress_for_shared_sources() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    let id = current_generation(&storage);
    assert!(valid_uuid_v4(&id));
    assert_eq!(
        serde_json::to_value(storage.load_library().unwrap()).unwrap(),
        json!({"version":1,"generation":id,"revision":0,"nextMaterialId":1,"materials":[]})
    );
    assert_eq!(save(&storage, &initial()), Ok(1));
    assert_eq!(save(&storage, &edit()), Ok(2));
    drop(storage);

    let reopened = open(&dir);
    assert_eq!(
        serde_json::to_value(reopened.load_library().unwrap()).unwrap(),
        json!({"version":1,"generation":id,"revision":2,"nextMaterialId":3,"materials":[edit()["upserts"][0], material(2)]})
    );
    assert_eq!(file_count(&dir), 2);
    assert_eq!(
        reopened.read_asset(&assets::hash(BOOK), &id).unwrap(),
        BASE64_STANDARD.encode(BOOK)
    );
    assert_eq!(
        reopened.read_asset(&assets::hash(QUIZ), &id).unwrap(),
        BASE64_STANDARD.encode(QUIZ)
    );
}

#[test]
fn reading_position_survives_reopen_and_participates_in_request_replay() {
    let dir = tempdir().unwrap();
    let mut request = initial();
    let progress = &mut request["upserts"][0]["progress"];
    progress["version"] = json!(4);
    progress["readingPosition"] = json!({"left":0,"top":621300});
    assert_eq!(save(&open(&dir), &request), Ok(1));
    let reopened = open(&dir);
    assert_eq!(save(&reopened, &request), Ok(1));
    let restored = reopened.load_library().unwrap();
    assert_eq!(json!(restored.materials[1]), request["upserts"][0]);
    assert_eq!(json!(restored.materials[0]), material(2));
    request["upserts"][0]["progress"]["readingPosition"]["top"] = json!(50);
    assert_eq!(save(&reopened, &request), Err(REVISION_CONFLICT.into()));
}

#[test]
fn independent_positions_survive_reopen_and_participate_in_request_replay() {
    let dir = tempdir().unwrap();
    let mut quiz: Value = serde_json::from_slice(QUIZ).unwrap();
    let extra = json!({"section":"课后复习","prompt":"如何选择？","referenceAnswer":"最长匹配"});
    quiz["questions"]
        .as_array_mut()
        .unwrap()
        .extend([extra.clone(), extra]);
    let bytes = serde_json::to_vec(&quiz).unwrap();
    let mut request = initial();
    request["assets"]
        .as_array_mut()
        .unwrap()
        .push(upload(&bytes));
    let item = &mut request["upserts"][1];
    item["quiz"] = source("混合章节.json", &bytes);
    item["progress"]["version"] = json!(3);
    item["progress"]["practice"] = json!({
        "answers":{"4":{"draft":"草稿","submitted":null,"result":null,"retrying":false}},
        "pages":{"3":1},
        "independent":{"activeGroup":3,"pages":{"3":2}}
    });
    assert_eq!(save(&open(&dir), &request), Ok(1));
    let reopened = open(&dir);
    assert_eq!(save(&reopened, &request), Ok(1));
    let mut other = request.clone();
    other["upserts"][1]["progress"]["practice"]["independent"]["activeGroup"] = json!(null);
    assert_eq!(save(&reopened, &other), Err(REVISION_CONFLICT.into()));
    let restored = reopened.load_library().unwrap();
    assert_eq!(restored.revision, 1);
    assert_eq!(json!(restored.materials[0]), request["upserts"][1]);
    assert_eq!(json!(restored.materials[1]), request["upserts"][0]);
}

#[test]
fn retry_after_lost_reply_is_idempotent_and_old_requests_cannot_resurrect_removed_data() {
    let dir = tempdir().unwrap();
    assert_eq!(save(&open(&dir), &initial()), Ok(1));
    let reopened = open(&dir);
    assert_eq!(save(&reopened, &initial()), Ok(1));
    assert_eq!(file_count(&dir), 2);
    let mut changed = initial();
    changed["order"] = json!([1, 2]);
    assert_eq!(save(&reopened, &changed), Err("CONFLICT".into()));
    assert_eq!(save(&reopened, &remove()), Ok(2));
    assert_eq!(file_count(&dir), 2);
    assert_eq!(save(&reopened, &initial()), Err("CONFLICT".into()));
    let mut reuse = initial();
    reuse["expectedRevision"] = json!(2);
    reuse["requestId"] = json!("2:8c1ff764-ab85-46b4-8405-79c6fa61be34");
    assert!(save(&reopened, &reuse).is_err());
    let mut last = remove();
    last["requestId"] = json!("2:8c1ff764-ab85-46b4-8405-79c6fa61be35");
    last["expectedRevision"] = json!(2);
    last["order"] = json!([]);
    last["removedIds"] = json!([1]);
    assert_eq!(save(&reopened, &last), Ok(3));
    assert_eq!(file_count(&dir), 0);
    let restored = open(&dir).load_library().unwrap();
    assert!(restored.materials.is_empty());
    assert_eq!(restored.next_material_id, 3);
}

#[test]
fn v1_receipts_still_recognize_the_same_request_after_restart() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    assert_eq!(save(&storage, &initial()), Ok(1));
    assert_eq!(save(&storage, &edit()), Ok(2));
    let receipt: String = storage
        .connection()
        .unwrap()
        .query_row(
            "SELECT fingerprint FROM library_meta WHERE id=1",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(
        receipt,
        "d1caa936bf33d877d9d282a0ade148f84a022dae85e0917a7c551aee6e3fb671"
    );
    drop(storage);
    assert_eq!(save(&open(&dir), &edit()), Ok(2));
}

#[test]
fn replay_must_match_the_persisted_order_counter_and_records() {
    for sql in [
        "DELETE FROM library_order WHERE material_id=1",
        "UPDATE library_meta SET next_material_id=8",
        "UPDATE library_entries SET material_name='其他资料' WHERE id=2",
    ] {
        let dir = tempdir().unwrap();
        let storage = open(&dir);
        assert_eq!(save(&storage, &initial()), Ok(1));
        storage.connection().unwrap().execute_batch(sql).unwrap();
        assert!(save(&storage, &initial()).is_err(), "{sql}");
        assert_eq!(file_count(&dir), 2);
    }
}

#[test]
fn skipped_deletes_and_order_inserts_are_rolled_back_before_issuing_a_receipt() {
    for event in ["DELETE ON library_entries", "INSERT ON library_order"] {
        let dir = tempdir().unwrap();
        let storage = open(&dir);
        assert_eq!(save(&storage, &initial()), Ok(1));
        let before = serde_json::to_value(storage.load_library().unwrap()).unwrap();
        storage
            .connection()
            .unwrap()
            .execute_batch(&format!(
                "CREATE TEMP TRIGGER skip BEFORE {event} BEGIN SELECT RAISE(IGNORE); END;"
            ))
            .unwrap();
        assert!(save(&storage, &remove()).is_err(), "{event}");
        drop(storage);
        let reopened = open(&dir);
        assert_eq!(
            serde_json::to_value(reopened.load_library().unwrap()).unwrap(),
            before
        );
        assert_eq!(save(&reopened, &remove()), Ok(2));
    }
}

#[test]
fn progress_that_cannot_be_restored_must_not_replace_the_last_good_record() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    assert_eq!(save(&storage, &initial()), Ok(1));
    let mut no_quiz = edit();
    no_quiz["upserts"][0]["quiz"] = Value::Null;
    assert!(save(&storage, &no_quiz).is_err());
    for (field, value) in [
        ("extra", json!(true)),
        ("practice", json!({"pages":{}, "answers":{}, "summary":{}})),
        ("practice", json!({"pages":{"0":0}, "answers":{}})),
        ("practice", json!({"pages":{}, "answers":{"02":{}}})),
        (
            "marks",
            json!({"1":{"highlight":[{"start":2, "end":1}], "underline":[]}}),
        ),
        (
            "notes",
            json!([{"sectionIndex":0,"range":null,"content":" "}]),
        ),
    ] {
        let mut invalid = edit();
        invalid["generation"] = json!(current_generation(&storage));
        invalid["upserts"][0]["progress"][field] = value;
        assert!(
            SaveRequest::deserialize(&invalid)
                .map_or(true, |request| storage.save_library(&request).is_err()),
            "{field}"
        );
    }
    drop(storage);
    let reopened = open(&dir);
    assert_eq!(save(&reopened, &initial()), Ok(1));
    assert_eq!(
        serde_json::to_value(&reopened.load_library().unwrap().materials[1].progress).unwrap(),
        material(1)["progress"]
    );
    assert_eq!(save(&reopened, &edit()), Ok(2));
}

#[test]
fn duplicate_question_keys_in_stored_json_must_not_silently_discard_answers() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    let raw = r#"{"version":1,"selectedSectionIndex":0,"marks":{},"notes":[],
        "practice":{"pages":{},"answers":{
            "1":{"draft":"原答案","submitted":null,"result":null,"retrying":false},
            "1":{"draft":"另一份答案","submitted":null,"result":null,"retrying":false}
        }}}"#;
    storage
        .connection()
        .unwrap()
        .execute("UPDATE library_entries SET progress=?1 WHERE id=1", [raw])
        .unwrap();
    drop(storage);
    let reopened = open(&dir);
    assert!(reopened.load_library().is_err());
    assert!(save(&reopened, &edit()).is_err());
    let unchanged: String = reopened
        .connection()
        .unwrap()
        .query_row(
            "SELECT progress FROM library_entries WHERE id=1",
            [],
            |row| row.get(0),
        )
        .unwrap();
    assert_eq!(unchanged, raw);
}

#[test]
fn names_and_source_extensions_must_be_readable_by_the_web_importers() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    for (role, name) in [("book", "教材.json"), ("quiz", "练习.txt")] {
        let mut invalid = initial();
        invalid["upserts"][0][role]["fileName"] = json!(name);
        assert!(save(&storage, &invalid).is_err(), "{role}");
    }
    let mut request = initial();
    request["upserts"][0]["materialName"] = json!("\u{feff}");
    assert!(save(&storage, &request).is_err());
    request["upserts"][0]["materialName"] = json!("\u{85}");
    request["upserts"][0]["book"]["fileName"] = json!("教材.TxT");
    request["upserts"][0]["quiz"]["fileName"] = json!("题库.JSON");
    assert_eq!(save(&storage, &request), Ok(1));
    assert_eq!(
        open(&dir).load_library().unwrap().materials[1].material_name,
        "\u{85}"
    );
}

#[cfg(unix)]
#[test]
fn refuses_a_different_regular_objects_directory_after_open() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    let objects = dir.path().join("objects");
    fs::rename(&objects, dir.path().join("previous")).unwrap();
    fs::create_dir(&objects).unwrap();
    assert!(save(&storage, &initial()).is_err(), "写入了替换目录");
    assert_eq!(file_count(&dir), 0);
    drop(storage);
    assert_eq!(open(&dir).load_library().unwrap().revision, 0);
}

#[cfg(unix)]
#[test]
fn refuses_an_app_data_directory_that_is_itself_a_symlink() {
    let dir = tempdir().unwrap();
    let outside = tempdir().unwrap();
    let link = dir.path().join("app");
    std::os::unix::fs::symlink(outside.path(), &link).unwrap();
    assert!(Storage::open(&link).is_err());
    assert!(!outside.path().join("pageloop.db").exists());
}

#[test]
fn concurrent_windows_must_compare_revisions_after_acquiring_the_write_lock() {
    let dir = tempdir().unwrap();
    let first = open(&dir);
    let second = open(&dir);
    assert_eq!(save(&first, &initial()), Ok(1));
    let start = Arc::new(Barrier::new(2));
    let write = |storage: Storage, request: Value| {
        let barrier = Arc::clone(&start);
        thread::spawn(move || {
            barrier.wait();
            save(&storage, &request)
        })
    };
    let a = write(first, edit());
    let b = write(second, remove());
    let results = (a.join().unwrap(), b.join().unwrap());
    let restored = open(&dir).load_library().unwrap();
    assert_eq!(restored.revision, 2);
    match results {
        (Ok(2), Err(message)) => {
            assert_eq!(message, "CONFLICT");
            assert_eq!(restored.materials.len(), 2);
            assert_eq!(restored.materials[0].progress.selected_section_index, 1);
        }
        (Err(message), Ok(2)) => {
            assert_eq!(message, "CONFLICT");
            assert_eq!(restored.materials.len(), 1);
            assert_eq!(restored.materials[0].progress.selected_section_index, 0);
        }
        _ => panic!("必须且只能提交一笔写入，实际结果 {results:?}"),
    }
}

#[test]
fn failed_quiz_replacement_preserves_prior_sources_and_answers_and_allows_retry() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    save(&storage, &edit()).unwrap();
    let old = serde_json::to_value(storage.load_library().unwrap()).unwrap();
    let mut replacement = edit();
    replacement["expectedRevision"] = json!(2);
    replacement["requestId"] = json!("2:8c1ff764-ab85-46b4-8405-79c6fa61be36");
    replacement["upserts"][0]["quiz"] = source("新版.json", OTHER);
    replacement["upserts"][0]["progress"]["practice"] = json!({"pages":{},"answers":{}});
    replacement["assets"] = json!([upload(OTHER)]);
    replacement["removedIds"] = json!([2]);
    replacement["order"] = json!([1]);
    storage
        .connection()
        .unwrap()
        .execute_batch(
            "CREATE TEMP TRIGGER reject BEFORE UPDATE ON library_meta
         BEGIN SELECT RAISE(ABORT,'模拟元数据写入失败'); END;",
        )
        .unwrap();
    assert!(save(&storage, &replacement).is_err());
    assert_eq!(file_count(&dir), 2);
    assert!(read(&storage, &assets::hash(QUIZ)).is_ok());
    assert_eq!(
        serde_json::to_value(open(&dir).load_library().unwrap()).unwrap(),
        old
    );
    drop(storage);
    let retry = open(&dir);
    assert_eq!(save(&retry, &replacement), Ok(3));
    assert_eq!(file_count(&dir), 2);
    assert!(read(&retry, &assets::hash(QUIZ)).is_err());
    assert!(read(&retry, &assets::hash(OTHER)).is_ok());
    assert_eq!(
        serde_json::to_value(&retry.load_library().unwrap().materials[0].progress).unwrap(),
        replacement["upserts"][0]["progress"]
    );
}

#[test]
fn rejects_invalid_commands_before_mutating_files_or_database() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    let mut partial = initial();
    partial["generation"] = json!(current_generation(&storage));
    partial["upserts"][0]
        .as_object_mut()
        .unwrap()
        .remove("quiz");
    assert!(serde_json::from_value::<SaveRequest>(partial).is_err());
    for (field, bad) in [
        ("version", json!(2)),
        ("nextMaterialId", json!(1)),
        ("requestId", json!("")),
        ("requestId", json!("0:")),
        ("requestId", json!("0:导入")),
        ("requestId", json!("0:00000000-0000-0000-0000-000000000000")),
        ("requestId", json!("1:8c1ff764-ab85-46b4-8405-79c6fa61be37")),
        ("order", json!([1, 1])),
        ("order", json!([1])),
        ("removedIds", json!([1])),
        ("upserts", json!([material(1), material(1)])),
        ("assets", json!([upload(BOOK), upload(BOOK)])),
        (
            "assets",
            json!([upload(BOOK),{"digest":assets::hash(QUIZ),"base64":"?"}]),
        ),
        (
            "assets",
            json!([upload(BOOK),{"digest":assets::hash(QUIZ),"base64":"YQ=="}]),
        ),
        ("assets", json!([])),
    ] {
        let mut request = initial();
        request[field] = bad;
        assert!(save(&storage, &request).is_err(), "{field}");
        assert_eq!(file_count(&dir), 0);
        assert_eq!(storage.load_library().unwrap().revision, 0);
    }
    assert!(read(&storage, "../pageloop.db").is_err());
}

#[test]
fn retrying_failed_imports_does_not_accumulate_identical_copies() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    let mut invalid = initial();
    invalid["assets"][1]["base64"] = json!("?");
    assert!(save(&storage, &invalid).is_err());
    drop(storage);
    let storage = open(&dir);
    assert!(save(&storage, &invalid).is_err());
    assert_eq!(file_count(&dir), 0);
    let recovery = dir.path().join("recovery");
    assert_eq!(fs::read_dir(&recovery).unwrap().count(), 1);
    assert_eq!(save(&storage, &initial()), Ok(1));
    assert_eq!(fs::read_dir(&recovery).unwrap().count(), 0);
    assert_eq!(file_count(&dir), 2);
    drop(storage);
    assert_eq!(
        read(&open(&dir), &assets::hash(BOOK)).unwrap(),
        BASE64_STANDARD.encode(BOOK)
    );
}

#[test]
fn missing_or_corrupt_asset_cannot_be_returned_or_overwritten() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    let digest = assets::hash(BOOK);
    let path = dir.path().join("objects").join(&digest);
    fs::write(&path, "损坏").unwrap();
    assert!(read(&storage, &digest).is_err());
    let mut duplicate = edit();
    duplicate["assets"] = json!([upload(BOOK)]);
    assert!(save(&storage, &duplicate).is_err());
    assert_eq!(fs::read_to_string(&path).unwrap(), "损坏");
    fs::remove_file(&path).unwrap();
    assert!(read(&storage, &digest).is_err());
    assert!(save(&storage, &edit()).is_err());
    assert_eq!(storage.load_library().unwrap().revision, 1);
}

#[test]
fn rejects_no_op_requests_without_replacing_the_last_receipt() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    let mut unchanged = edit();
    unchanged["upserts"] = json!([]);
    unchanged["order"] = json!([2, 1]);
    assert!(save(&storage, &unchanged).is_err());
    unchanged["upserts"] = json!([material(1)]);
    assert!(save(&storage, &unchanged).is_err());
    assert_eq!(save(&storage, &initial()), Ok(1));
    unchanged["nextMaterialId"] = json!(4);
    assert_eq!(save(&storage, &unchanged), Ok(2));
    assert_eq!(storage.load_library().unwrap().next_material_id, 4);
}

#[test]
fn rejects_new_references_to_replaced_bytes_without_upload_and_allows_repair() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    let path = dir.path().join("objects").join(assets::hash(BOOK));
    fs::write(&path, "外部文件").unwrap();
    let mut reuse = edit();
    reuse["upserts"] = json!([material(3)]);
    reuse["order"] = json!([3, 2, 1]);
    reuse["nextMaterialId"] = json!(4);
    assert!(save(&storage, &reuse).is_err());
    assert_eq!(storage.load_library().unwrap().revision, 1);
    assert_eq!(fs::read_to_string(&path).unwrap(), "外部文件");
    fs::write(path, BOOK).unwrap();
    assert_eq!(save(&storage, &reuse), Ok(2));
}

#[test]
fn removing_the_last_reference_preserves_a_file_replaced_externally() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    let path = dir.path().join("objects").join(assets::hash(QUIZ));
    fs::write(&path, "外部文件").unwrap();
    let mut last = remove();
    last["removedIds"] = json!([1, 2]);
    last["order"] = json!([]);
    assert_eq!(save(&storage, &last), Ok(2));
    assert_eq!(fs::read_to_string(path).unwrap(), "外部文件");
    assert_eq!(file_count(&dir), 1);
    assert!(open(&dir).load_library().unwrap().materials.is_empty());
}

#[test]
fn mismatched_receipt_must_not_acknowledge_a_different_revision() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    storage
        .connection()
        .unwrap()
        .execute("UPDATE library_meta SET revision=5", [])
        .unwrap();
    assert!(save(&storage, &initial()).is_err());
    assert!(storage.load_library().is_err());
}

#[test]
fn a_broken_asset_reference_blocks_recovery_and_mutation() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    let other = Connection::open(dir.path().join("pageloop.db")).unwrap();
    other
        .execute_batch("PRAGMA foreign_keys=OFF; DELETE FROM library_assets")
        .unwrap();
    assert!(storage.load_library().is_err());
    assert!(save(&storage, &remove()).is_err());
    assert_eq!(file_count(&dir), 2);
}

#[test]
fn a_missing_catalog_must_not_purge_registered_originals_on_the_next_save() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    storage
        .connection()
        .unwrap()
        .execute_batch("DELETE FROM library_order; DELETE FROM library_entries;")
        .unwrap();
    let mut advance = remove();
    advance["removedIds"] = json!([]);
    advance["order"] = json!([]);
    advance["nextMaterialId"] = json!(4);
    let recovered = storage.load_library();
    let saved = save(&storage, &advance);
    assert_eq!(file_count(&dir), 2);
    assert!(recovered.is_err());
    assert!(saved.is_err());
}

#[test]
fn opening_a_catalog_must_not_write_to_another_databases_hard_link() {
    let dir = tempdir().unwrap();
    let db = dir.path().join("pageloop.db");
    let other = dir.path().join("other.db");
    fs::write(&other, []).unwrap();
    fs::hard_link(&other, &db).unwrap();
    assert!(Storage::open(dir.path()).is_err());
    assert!(fs::read(&other).unwrap().is_empty());
}

#[test]
fn missing_database_must_not_initialize_over_managed_files() {
    let dir = tempdir().unwrap();
    save(&open(&dir), &initial()).unwrap();
    let db = dir.path().join("pageloop.db");
    fs::remove_file(&db).unwrap();
    assert!(Storage::open(dir.path()).is_err());
    assert!(!db.exists());
    assert_eq!(file_count(&dir), 2);
}

#[test]
fn empty_database_must_not_initialize_over_legacy_files() {
    let dir = tempdir().unwrap();
    let legacy = LegacyStorage::open(dir.path().to_owned()).unwrap();
    legacy.save_book("教材.txt", "正文").unwrap();
    drop(legacy);
    let db = dir.path().join("pageloop.db");
    fs::write(&db, []).unwrap();
    assert!(Storage::open(dir.path()).is_err());
    assert_eq!(db.metadata().unwrap().len(), 0);
    assert_eq!(fs::read_dir(dir.path().join("files")).unwrap().count(), 1);
}

#[test]
fn interrupted_legacy_session_is_not_migrated_as_an_empty_library() {
    let dir = tempdir().unwrap();
    let legacy = LegacyStorage::open(dir.path().to_owned()).unwrap();
    legacy.save_book("教材.txt", "正文").unwrap();
    drop(legacy);
    let db = Connection::open(dir.path().join("pageloop.db")).unwrap();
    db.execute("DELETE FROM reader_session", []).unwrap();
    assert!(Storage::open(dir.path()).is_err());
    db.execute(
        "INSERT INTO reader_session(id,book_material_id) VALUES(1,1)",
        [],
    )
    .unwrap();
    assert_eq!(open(&dir).load_library().unwrap().materials.len(), 1);
}

#[test]
fn rejects_newer_schema_without_resetting_database() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    storage
        .connection()
        .unwrap()
        .pragma_update(None, "user_version", 3)
        .unwrap();
    assert!(storage.load_library().is_err());
    assert!(save(&storage, &edit()).is_err());
    assert!(Storage::open(dir.path()).is_err());
    assert_eq!(file_count(&dir), 2);
    let version: i64 = storage
        .connection()
        .unwrap()
        .query_row("PRAGMA user_version", [], |r| r.get(0))
        .unwrap();
    assert_eq!(version, 3);
}

#[test]
fn interrupted_migration_keeps_originals_and_retries_once_files_are_restored() {
    let dir = tempdir().unwrap();
    let legacy = LegacyStorage::open(dir.path().to_owned()).unwrap();
    legacy
        .save_book("原书.txt", std::str::from_utf8(BOOK).unwrap())
        .unwrap();
    drop(legacy);
    let raw = Connection::open(dir.path().join("pageloop.db")).unwrap();
    raw.execute_batch(
        "INSERT INTO materials(kind,file_name,rel_path,created_at) VALUES ('quiz','旧题库.json','files/quiz.json',0);
         UPDATE reader_session SET quiz_material_id=last_insert_rowid(), selected_section_index=1 WHERE id=1;"
    ).unwrap();
    assert!(Storage::open(dir.path()).is_err());
    let version: i64 = raw
        .query_row("PRAGMA user_version", [], |r| r.get(0))
        .unwrap();
    assert_eq!(version, 0);
    assert_eq!(file_count(&dir), 0);
    let recovery = dir.path().join("recovery");
    assert!(Storage::open(dir.path()).is_err());
    assert_eq!(fs::read_dir(&recovery).unwrap().count(), 1);
    let quiz = dir.path().join("files/quiz.json");
    fs::write(&quiz, QUIZ).unwrap();
    let storage = open(&dir);
    assert_eq!(fs::read_dir(&recovery).unwrap().count(), 0);
    let migrated = storage.load_library().unwrap();
    assert_eq!(migrated.materials.len(), 1);
    assert_eq!(migrated.materials[0].progress.selected_section_index, 1);
    assert_eq!(
        storage
            .read_asset(&assets::hash(QUIZ), &migrated.generation)
            .unwrap(),
        BASE64_STANDARD.encode(QUIZ)
    );
    assert_eq!(fs::read(&quiz).unwrap(), QUIZ);
    assert_eq!(open(&dir).load_library().unwrap().materials.len(), 1);
    assert_eq!(file_count(&dir), 2);
}

#[test]
fn a_busy_writer_can_retry_the_same_request_without_orphan_files() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    storage
        .connection()
        .unwrap()
        .busy_timeout(Duration::ZERO)
        .unwrap();
    let mut other = Connection::open(dir.path().join("pageloop.db")).unwrap();
    let lock = other
        .transaction_with_behavior(TransactionBehavior::Immediate)
        .unwrap();
    let error = save(&storage, &initial()).unwrap_err();
    assert!(error.contains("占用"));
    assert_eq!(storage.load_library().unwrap().revision, 0);
    assert_eq!(file_count(&dir), 0);
    lock.rollback().unwrap();
    assert_eq!(save(&storage, &initial()), Ok(1));
    assert_eq!(file_count(&dir), 2);
}

#[cfg(unix)]
#[test]
fn refuses_symlinked_files_directories_and_legacy_paths() {
    use std::os::unix::fs::symlink;
    let dir = tempdir().unwrap();
    let original = dir.path().join("outside.txt");
    fs::write(&original, BOOK).unwrap();
    let base = dir.path().join("app");
    let storage = Storage::open(&base).unwrap();
    let objects = base.join("objects");
    let link = objects.join(assets::hash(BOOK));
    symlink(&original, &link).unwrap();
    assert!(save(&storage, &initial()).is_err());
    fs::remove_file(&link).unwrap();
    fs::remove_dir(&objects).unwrap();
    symlink(dir.path(), &objects).unwrap();
    assert!(save(&storage, &initial()).is_err());
    assert!(Storage::open(&base).is_err());
    assert!(!dir.path().join(assets::hash(BOOK)).exists());

    let legacy_base = dir.path().join("legacy");
    let legacy = LegacyStorage::open(legacy_base.clone()).unwrap();
    legacy.save_book("旧书.txt", "内容").unwrap();
    drop(legacy);
    let db = Connection::open(legacy_base.join("pageloop.db")).unwrap();
    db.execute(
        "UPDATE materials SET rel_path='files/../../outside.txt'",
        [],
    )
    .unwrap();
    assert!(Storage::open(&legacy_base).is_err());
    symlink(&original, legacy_base.join("files/link")).unwrap();
    db.execute("UPDATE materials SET rel_path='files/link'", [])
        .unwrap();
    assert!(Storage::open(&legacy_base).is_err());
    assert_eq!(fs::read(original).unwrap(), BOOK);
}

#[test]
fn load_read_write_and_replay_are_scoped_to_one_generation() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    let id = current_generation(&storage);
    assert!(
        SaveRequest::deserialize(&initial()).is_err(),
        "缺少库代号的旧协议通过了校验"
    );
    let bind = |mut data: Value| {
        data["generation"] = json!(id);
        SaveRequest::deserialize(&data).unwrap()
    };
    let import = bind(initial());
    let edit = bind(edit());
    assert_eq!(storage.save_library(&import), Ok(1));
    let next = new_uuid_v4().unwrap();
    let other = Connection::open(dir.path().join("pageloop.db")).unwrap();
    other
        .execute("UPDATE library_identity SET generation=?1", [&next])
        .unwrap();
    assert_eq!(storage.save_library(&import), Err(REVISION_CONFLICT.into()));
    assert_eq!(storage.save_library(&edit), Err(REVISION_CONFLICT.into()));
    assert_eq!(
        storage.read_asset(&assets::hash(BOOK), &id),
        Err(REVISION_CONFLICT.into())
    );
    let reopened = open(&dir);
    let library = reopened.load_library().unwrap();
    assert_eq!(library.generation, next);
    assert_eq!(library.revision, 1);
    assert_eq!(library.next_material_id, 3);
    assert_eq!(library.materials[0].id, 2);
    assert_eq!(
        reopened.read_asset(&assets::hash(BOOK), &next).unwrap(),
        BASE64_STANDARD.encode(BOOK)
    );
}

#[test]
fn generation_migration_preserves_order_sources_counter_and_last_receipt() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    save(&storage, &edit()).unwrap();
    let old = serde_json::to_value(storage.load_library().unwrap()).unwrap();
    // v1 与 v2 的资料表完全相同，去除 v2 新增的两张表模拟升级前已有保存回执的库。
    storage
        .connection()
        .unwrap()
        .execute_batch(
            "DROP TABLE backup_exports; DROP TABLE library_identity; PRAGMA user_version=1;",
        )
        .unwrap();
    drop(storage);
    let storage = open(&dir);
    let new_id = current_generation(&storage);
    assert!(valid_uuid_v4(&new_id));
    let mut expected = old;
    expected["generation"] = json!(new_id);
    assert_eq!(
        serde_json::to_value(storage.load_library().unwrap()).unwrap(),
        expected
    );
    assert_eq!(save(&storage, &edit()), Ok(2));
    drop(storage);
    let reopened = open(&dir);
    assert_eq!(
        migration::version(&reopened.connection().unwrap()).unwrap(),
        2
    );
    assert_eq!(current_generation(&reopened), new_id);
    assert_eq!(
        read(&reopened, &assets::hash(QUIZ)).unwrap(),
        BASE64_STANDARD.encode(QUIZ)
    );
    assert_eq!(file_count(&dir), 2);
}

#[test]
fn generation_changed_during_write_cannot_receive_a_save_receipt() {
    let dir = tempdir().unwrap();
    let storage = open(&dir);
    save(&storage, &initial()).unwrap();
    let before = serde_json::to_value(storage.load_library().unwrap()).unwrap();
    storage
        .connection()
        .unwrap()
        .execute_batch(
            "CREATE TEMP TRIGGER replace_identity AFTER UPDATE ON library_meta
         BEGIN UPDATE library_identity SET generation='18e06d1a-8f33-4b22-a760-d08bf12d6619'; END;",
        )
        .unwrap();
    assert_eq!(save(&storage, &edit()), Err(REVISION_CONFLICT.into()));
    drop(storage);
    let reopened = open(&dir);
    assert_eq!(
        serde_json::to_value(reopened.load_library().unwrap()).unwrap(),
        before
    );
    assert_eq!(save(&reopened, &initial()), Ok(1));
    assert_eq!(file_count(&dir), 2);
}
