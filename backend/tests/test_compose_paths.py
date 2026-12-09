"""部署约束：持久化缓存不能遮住镜像内的 Python 源码包。"""
from pathlib import Path, PurePosixPath
import re
import unittest


ROOT = Path(__file__).resolve().parents[2]
COMPOSE_FILES = (ROOT / "docker-compose.yml", ROOT / "deploy" / "docker-compose.yml")


class ComposePathTests(unittest.TestCase):
    def test_cache_retains_volume_identity_and_matches_environment_path(self):
        for path in COMPOSE_FILES:
            with self.subTest(compose=str(path.relative_to(ROOT))):
                text = path.read_text()
                cache = re.search(r"^\s+LOCAL_EMBEDDING_CACHE:\s*(\S+)\s*$", text, re.MULTILINE)
                mount = re.search(r"^\s+-\s+app_models:(\S+)\s*$", text, re.MULTILINE)
                self.assertIsNotNone(cache)
                self.assertIsNotNone(mount)
                self.assertEqual(cache.group(1), "/app/model_cache")
                self.assertEqual(mount.group(1), cache.group(1))
                self.assertRegex(text, r"(?m)^  app_models:\s*$")

    def test_application_mounts_cannot_overlay_python_packages(self):
        packages = [PurePosixPath("/app") / path.name for path in (ROOT / "backend").iterdir()
                    if path.is_dir() and (path / "__init__.py").is_file()]
        self.assertIn(PurePosixPath("/app/models"), packages)
        for path in COMPOSE_FILES:
            text = path.read_text()
            mounts = re.findall(r"^\s+-\s+[A-Za-z_]\w*:(/app(?:/[^\s:]+)?)\s*$", text, re.MULTILINE)
            self.assertTrue(mounts)
            for target in map(PurePosixPath, mounts):
                for package in packages:
                    with self.subTest(compose=str(path.relative_to(ROOT)), target=str(target), package=str(package)):
                        self.assertFalse(target == package or target in package.parents or package in target.parents,
                                         "应用数据卷不能遮住源码包，也不能存放在源码包中")


if __name__ == "__main__":
    unittest.main()
