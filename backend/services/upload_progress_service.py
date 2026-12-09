"""单进程上传的临时处理进度；文档与向量仍由 Qdrant 持久化。"""
from threading import Lock
from time import monotonic

from fastapi import HTTPException

_entries: dict[str, tuple[float, dict]] = {}
_lock = Lock()
_TTL_SECONDS = 3600
_MAX_ENTRIES = 1000


def start_upload(upload_id: str):
    now = monotonic()
    with _lock:
        for key, (updated, _) in list(_entries.items()):
            if now - updated > _TTL_SECONDS:
                del _entries[key]
        if upload_id in _entries:
            raise HTTPException(status_code=409, detail="上传标识已使用，请重新发起导入。")
        if len(_entries) >= _MAX_ENTRIES:
            # 优先清理已结束的记录，保留正在处理的任务。
            finished = next((key for key, (_, value) in _entries.items() if value["stage"] in ("completed", "error")), None)
            if finished is None:
                raise HTTPException(status_code=503, detail="正在处理的文档过多，请稍后重试。")
            del _entries[finished]
        _entries[upload_id] = (now, {"stage": "extracting", "completed": 0, "total": 0})


def update_upload(upload_id: str | None, stage: str, **details):
    if upload_id is None:
        return
    with _lock:
        if upload_id in _entries:
            _, value = _entries[upload_id]
            _entries[upload_id] = (monotonic(), {**value, "stage": stage, **details})


def get_upload_progress(upload_id: str) -> dict:
    with _lock:
        entry = _entries.get(upload_id)
        if entry is None or monotonic() - entry[0] > _TTL_SECONDS:
            raise HTTPException(status_code=404, detail="尚未收到文件，或处理进度已过期。")
        return dict(entry[1])
