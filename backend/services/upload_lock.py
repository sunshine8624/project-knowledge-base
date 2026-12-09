"""同一上传目录内的同名导入互斥；进程退出时操作系统会释放锁。"""
import errno
import os
from contextlib import contextmanager
from hashlib import sha256
from pathlib import Path

from fastapi import HTTPException


@contextmanager
def reserve_filename(upload_dir: str, filename: str):
    locks = Path(upload_dir) / ".locks"
    locks.mkdir(exist_ok=True)
    # 不删除锁文件，以免等待者与新请求锁到两个不同的 inode。
    with (locks / sha256(filename.encode()).hexdigest()).open("a+b") as handle:
        try:
            if os.name == "nt":
                import msvcrt
                handle.seek(0)
                msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as exc:
            if exc.errno not in (errno.EAGAIN, errno.EACCES):
                raise
            raise HTTPException(409, "同名文档正在导入，请等待本次导入完成。") from exc
        yield
