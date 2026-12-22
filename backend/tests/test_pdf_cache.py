from __future__ import annotations

from pathlib import Path

from pdf import common


def _build_cache(monkeypatch, cache_dir: Path | None):
    if cache_dir is None:
        monkeypatch.delenv("PDF_CACHE_DIR", raising=False)
    else:
        monkeypatch.setenv("PDF_CACHE_DIR", str(cache_dir))

    return common._build_cache()


def test_pdf_cache_disabled_without_cache_dir(monkeypatch):
    cache = _build_cache(monkeypatch, None)

    assert isinstance(cache, common.NoCache)


def test_pdf_cache_disabled_for_group_writable_dir(monkeypatch, tmp_path):
    cache_dir = tmp_path / "pdf-cache"
    cache_dir.mkdir(mode=0o777)
    cache_dir.chmod(0o777)

    cache = _build_cache(monkeypatch, cache_dir)

    assert isinstance(cache, common.NoCache)


def test_pdf_cache_enabled_for_owner_only_dir(monkeypatch, tmp_path):
    cache_dir = tmp_path / "pdf-cache"
    cache_dir.mkdir(mode=0o700)
    cache_dir.chmod(0o700)

    cache = _build_cache(monkeypatch, cache_dir)

    try:
        assert not isinstance(cache, common.NoCache)
        cache.set("smoke", "ok", expire=None)
        assert cache.get("smoke") == "ok"
    finally:
        cache.close()
