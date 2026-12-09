"""只读复制旧 PostgreSQL/pgvector 文档与向量到 Qdrant；不会修改源库。"""
import argparse
import math
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from models.schema import DocumentInfo
from services.qdrant_service import close_database, get_document, get_doc_chunks, insert_chunks


def normalized(vector):
    length = math.sqrt(sum(value * value for value in vector))
    return [value / length for value in vector]


def same_vectors(saved, source):
    # Qdrant COSINE 集合会归一化向量，并以 float32 存储。
    return len(saved) == len(source) and all(
        len(left) == len(right) and all(math.isclose(a, b, rel_tol=1e-5, abs_tol=1e-6) for a, b in zip(normalized(left), normalized(right)))
        for left, right in zip(saved, source)
    )


def migrate(args):
    # 历史驱动仅为迁移依赖，不进入应用镜像。
    import psycopg
    from psycopg import sql
    from psycopg.rows import dict_row
    from pgvector.psycopg import register_vector

    migrated = skipped = 0
    try:
        with psycopg.connect(args.source_url, row_factory=dict_row, options="-c default_transaction_read_only=on") as source:
            register_vector(source)
            for row in source.execute("SELECT * FROM rag_documents ORDER BY created_at, doc_id").fetchall():
                document = DocumentInfo.model_validate(row)
                if document.model_provider not in ("openai", "bailian"):
                    raise ValueError(f"{document.doc_id}: 不支持的源服务商")
                rows = source.execute(sql.SQL(
                    "SELECT content, vector FROM {} WHERE doc_id = %s ORDER BY chunk_index"
                ).format(sql.Identifier(f"rag_chunks_{document.model_provider}")), (document.doc_id,)).fetchall()
                chunks = [item["content"] for item in rows]
                vectors = [item["vector"].tolist() for item in rows]
                if len(chunks) != document.chunk_count:
                    raise ValueError(f"{document.doc_id}: 源文档与分块数量不一致，停止迁移")
                if args.dry_run:
                    print(f"待迁移 {document.doc_id}: {document.model_provider}, {len(chunks)} 个分块")
                    continue
                existing = get_document(document.doc_id)
                if existing:
                    saved = get_doc_chunks(document.doc_id, existing.model_provider)
                    if existing != document or [item["content"] for item in saved] != chunks or not same_vectors([item["vector"] for item in saved], vectors):
                        raise ValueError(f"{document.doc_id}: Qdrant 已有不同内容，停止迁移；不会覆盖")
                    skipped += 1
                else:
                    insert_chunks(document.doc_id, chunks, vectors, document.model_provider, document=document)
                    migrated += 1
                print(f"已校验 {document.doc_id}: {len(chunks)} 个分块")
        print(f"完成：迁移 {migrated} 篇，校验后跳过 {skipped} 篇，dry_run={args.dry_run}")
    finally:
        close_database()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-url", required=True, help="旧 PostgreSQL 连接串，仅用于只读复制")
    parser.add_argument("--dry-run", action="store_true", help="仅读取源库，不连接或写入 Qdrant")
    migrate(parser.parse_args())
