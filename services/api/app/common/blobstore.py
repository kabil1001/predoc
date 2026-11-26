"""Audio clip storage: local filesystem in dev/test, S3 (SSE-KMS, ap-south-1) when deployed."""

from pathlib import Path
from typing import Protocol

import anyio


class BlobStore(Protocol):
    async def put(self, key: str, data: bytes, content_type: str) -> None: ...

    async def delete_prefix(self, prefix: str) -> int: ...

    async def delete_session_audio(self, hospital_id: str, session_id: str) -> int: ...


class LocalBlobStore:
    def __init__(self, root: Path) -> None:
        self.root = root

    async def put(self, key: str, data: bytes, content_type: str) -> None:
        def _write() -> None:
            path = self.root / key
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_bytes(data)

        await anyio.to_thread.run_sync(_write)

    async def delete_prefix(self, prefix: str) -> int:
        def _delete() -> int:
            base = self.root / prefix
            if not base.exists():
                return 0
            files = [p for p in base.rglob("*") if p.is_file()]
            for p in files:
                p.unlink()
            return len(files)

        return await anyio.to_thread.run_sync(_delete)

    async def delete_session_audio(self, hospital_id: str, session_id: str) -> int:
        def _delete() -> int:
            base = self.root / "audio" / hospital_id
            n = 0
            for d in base.glob(f"*/{session_id}") if base.exists() else []:
                for f in d.rglob("*"):
                    if f.is_file():
                        f.unlink()
                        n += 1
            return n

        return await anyio.to_thread.run_sync(_delete)


class S3BlobStore:
    def __init__(self, bucket: str, kms_key_id: str) -> None:
        import boto3

        self._s3 = boto3.client("s3")
        self.bucket = bucket
        self.kms_key_id = kms_key_id

    async def put(self, key: str, data: bytes, content_type: str) -> None:
        await anyio.to_thread.run_sync(
            lambda: self._s3.put_object(
                Bucket=self.bucket, Key=key, Body=data, ContentType=content_type,
                ServerSideEncryption="aws:kms", SSEKMSKeyId=self.kms_key_id,
            )
        )

    async def delete_prefix(self, prefix: str) -> int:
        def _delete() -> int:
            count = 0
            for page in self._s3.get_paginator("list_objects_v2").paginate(Bucket=self.bucket, Prefix=prefix):
                keys = [{"Key": o["Key"]} for o in page.get("Contents", [])]
                if keys:
                    self._s3.delete_objects(Bucket=self.bucket, Delete={"Objects": keys})
                    count += len(keys)
            return count

        return await anyio.to_thread.run_sync(_delete)

    async def delete_session_audio(self, hospital_id: str, session_id: str) -> int:
        import anyio

        def _delete() -> int:
            count = 0
            prefix = f"audio/{hospital_id}/"
            for page in self._s3.get_paginator("list_objects_v2").paginate(Bucket=self.bucket, Prefix=prefix):
                keys = [{"Key": o["Key"]} for o in page.get("Contents", []) if f"/{session_id}/" in o["Key"]]
                if keys:
                    self._s3.delete_objects(Bucket=self.bucket, Delete={"Objects": keys})
                    count += len(keys)
            return count

        return await anyio.to_thread.run_sync(_delete)
