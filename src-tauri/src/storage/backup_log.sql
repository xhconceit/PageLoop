-- 本库的发布记录不进入备份包。只保存目录和文件身份，不存用户选择的路径。
CREATE TABLE backup_exports (
    operation_id TEXT PRIMARY KEY CHECK (length(operation_id)=36),
    backup_id TEXT UNIQUE NOT NULL CHECK (length(backup_id)=36 AND backup_id <> operation_id),
    directory_id TEXT NOT NULL,
    file_id TEXT NOT NULL,
    digest TEXT NOT NULL CHECK (length(digest)=64 AND digest NOT GLOB '*[^0-9a-f]*'),
    receipt TEXT NOT NULL CHECK (json_valid(receipt)),
    state TEXT NOT NULL CHECK (state IN ('pending','published','unconfirmed')),
    acknowledged INTEGER NOT NULL DEFAULT 0 CHECK (acknowledged=0 OR (acknowledged=1 AND state='published'))
) STRICT;
CREATE UNIQUE INDEX backup_pending_directory ON backup_exports(directory_id)
    WHERE state IN ('pending','published') AND acknowledged=0;
