"""AssetInventoryService + LogoRanker : détection HTML, téléchargement borné sur un serveur local, analyse
Pillow/SVG, doublons, statut de réutilisation, sécurité (SSRF, policy, tailles) et choix du logo."""

from __future__ import annotations

import io
from pathlib import Path

import httpx
import pytest
from brand_helpers import FIXTURES, LocalOnlySafety, make_ctx
from PIL import Image

from app.core.policy import PolicyGuard
from app.services.assets import (
    AssetInventoryService,
    AssetPage,
    analyze_raster,
    analyze_svg,
    detect_candidates,
)

ENTITY = "Les Jardins du Golfe"


@pytest.fixture
async def client():
    async with httpx.AsyncClient() as c:
        yield c


def page_of(local_site: str, name: str, doc: str) -> AssetPage:
    html = (FIXTURES / name).read_text(encoding="utf-8")
    return AssetPage(url=f"{local_site}/{name}", document_id=doc, html=html)


def service(paths, settings, client, *, node_guard=None) -> AssetInventoryService:
    return AssetInventoryService(
        paths=paths,
        official_domains={"127.0.0.1"},
        client=client,
        settings=settings,
        guard=node_guard or PolicyGuard(),
        url_safety=LocalOnlySafety(),
    )


def by_url(inventory: dict, suffix: str) -> dict:
    matches = [a for a in inventory["assets"] if a["source_url"].endswith(suffix)]
    assert len(matches) == 1, f"{suffix}: {len(matches)} asset(s)"
    return matches[0]


# --- détection (sans réseau) ----------------------------------------------------------------------------


def test_detection_reads_html_context(settings):
    page = AssetPage(
        url="https://www.site.example/fr/",
        document_id="doc_1",
        html=(FIXTURES / "hotel.html").read_text(encoding="utf-8"),
    )
    candidates, manifests = detect_candidates(page, settings.config["brand"]["assets"])
    found = {c.url.removeprefix("https://www.site.example"): c for c in candidates}

    logo = found["/img/logo-jardins.png"]
    assert logo.html_location == "header" and logo.linked_to_home is True
    assert logo.json_ld_logo is True  # JSON-LD et <img> du header fusionnés (même URL)
    assert logo.alt == ENTITY
    assert found["/img/chambre.jpg"].license == "https://creativecommons.org/licenses/by/4.0/"
    assert found["/img/chambre.jpg"].attribution == "Photo : J. Santoni"
    assert found["/img/chambre-copie.jpg"].kind == "img"  # data-src (chargement différé)
    assert found["/img/hero.jpg"].kind == "css_background"  # url() d'une règle <style>
    assert found["/img/og.jpg"].kind == "og_image"
    assert found["/favicon.png"].kind == "favicon"
    assert found["/apple-touch-icon.png"].kind == "touch_icon"
    assert found["/img/logo-jardins-white.png"].html_location == "footer"
    assert "http://10.0.0.1/tracker.gif" in {c.url for c in candidates}  # détecté ; bloqué au téléchargement
    assert manifests == ["https://www.site.example/site.webmanifest"]


def test_inline_svg_only_in_logo_zones_and_srcset_largest(settings):
    page = AssetPage(
        url="https://asso.example/",
        document_id="doc_2",
        html=(FIXTURES / "association.html").read_text(encoding="utf-8")
        + '<img srcset="/a-400.jpg 400w, /a-1200.jpg 1200w, /a-800.jpg 800w" alt="srcset">'
        + '<img src="data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22/%3E" alt="inline">'
        + '<video src="/film.mp4"></video>',
    )
    candidates, _ = detect_candidates(page, settings.config["brand"]["assets"])
    svgs = [c for c in candidates if c.kind == "svg_inline"]
    assert len(svgs) == 1  # le logo du bandeau ; l'icône décorative de <main> est ignorée
    assert svgs[0].html_location == "header" and svgs[0].linked_to_home
    assert svgs[0].inline_bytes.startswith(b"<svg") and svgs[0].inline_bytes.endswith(b"</svg>")
    urls = {c.url for c in candidates}
    assert "https://asso.example/a-1200.jpg" in urls and "https://asso.example/a-400.jpg" not in urls
    assert any(c.kind == "data_uri" and c.inline_bytes for c in candidates)
    assert any(c.kind == "video" for c in candidates)


def test_svg_is_read_as_text_without_rendering():
    svg = (
        b'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 40"><rect fill="#2E7D32"/>'
        b'<path fill="#f9a825"/><path fill="#2e7d32"/><script>alert(1)</script></svg>'
    )
    meta = analyze_svg(svg, 5)
    assert (meta["width"], meta["height"], meta["is_vector"]) == (120, 40, True)
    assert meta["dominant_colors"] == ["#2e7d32", "#f9a825"]


def test_raster_analysis_and_decompression_bomb_refused():
    img = Image.new("RGBA", (40, 20), (0, 0, 0, 0))
    img.paste((224, 122, 45, 255), (0, 0, 30, 20))
    buf = io.BytesIO()
    img.save(buf, "PNG")
    meta = analyze_raster(buf.getvalue(), 3, 40_000_000)
    assert (meta["format"], meta["mime_type"], meta["width"], meta["height"]) == ("png", "image/png", 40, 20)
    assert meta["has_transparency"] is True and meta["dominant_colors"][0] == "#e07a2d"

    bomb = io.BytesIO()
    Image.new("1", (9000, 5000)).save(bomb, "PNG")  # petit fichier, 45 Mpx une fois décodé
    with pytest.raises(Image.DecompressionBombError):
        analyze_raster(bomb.getvalue(), 3, 40_000_000)


# --- inventaire complet sur le serveur local -------------------------------------------------------------


async def test_inventory_picks_the_right_logo_among_images(local_site, paths, settings, client):
    result = await service(paths, settings, client).build(
        [page_of(local_site, "hotel.html", "doc_HOTEL")], make_ctx("crawl"), entity_name=ENTITY
    )
    inv = result.inventory

    logo = by_url(inv, "/img/logo-jardins.png")
    assert result.primary_logo_ref == logo["asset_id"] and logo["asset_type"] == "logo"
    assert result.logo_status == "found"
    assert result.logo_candidates[0].asset_id == logo["asset_id"]
    assert {"in_header", "linked_to_home", "json_ld_logo", "entity_name_match", "transparency"} <= set(
        result.logo_candidates[0].reasons
    )
    white = by_url(inv, "/img/logo-jardins-white.png")
    assert white["asset_type"] == "logo_variant" and result.variant_refs == [white["asset_id"]]
    partner = by_url(inv, "/img/partenaire-logo.png")
    assert partner["asset_type"] != "logo"  # logo d'un partenaire en pied de page : jamais choisi
    assert logo["recommended_usage"] == ["header_logo"]

    meta = logo["detected_metadata"]
    assert (meta["width"], meta["height"], meta["format"], meta["has_transparency"]) == (240, 80, "png", True)
    assert "#0b3d5c" in meta["dominant_colors"]
    assert meta["content_hash"].startswith("sha256:") and (paths.root / logo["local_path"]).exists()
    assert logo["reuse_status"] == "owned_by_entity_presumed"
    assert logo["source_document_id"] == "doc_HOTEL"

    hero = by_url(inv, "/img/hero.jpg")
    assert hero["asset_type"] == "background" and "section_cover" in hero["recommended_usage"]
    assert by_url(inv, "/img/og.jpg")["asset_type"] == "photo"
    assert by_url(inv, "/img/icon-wifi.png")["asset_type"] == "icon"
    chambre = by_url(inv, "/img/chambre.jpg")
    assert chambre["license"] and chambre["attribution"] == "Photo : J. Santoni"

    assert result.favicon_ref == by_url(inv, "/favicon.png")["asset_id"]
    # icône du manifest (512 px) préférée à l'apple-touch-icon (180 px)
    assert result.app_icon_candidate_ref == by_url(inv, "/icon-512.png")["asset_id"]
    assert by_url(inv, "/icon-512.png")["detection_context"]["html_location"] == "manifest"


async def test_duplicates_external_assets_and_ssrf(local_site, paths, settings, client):
    result = await service(paths, settings, client).build(
        [page_of(local_site, "hotel.html", "doc_HOTEL")], make_ctx("crawl")
    )
    inv = result.inventory

    original, copy = by_url(inv, "/img/chambre.jpg"), by_url(inv, "/img/chambre-copie.jpg")
    assert original["duplicate_group_id"] and original["duplicate_group_id"] == copy["duplicate_group_id"]
    assert original["local_path"] == copy["local_path"]  # un seul fichier sur disque (nommé par hash)

    external = by_url(inv, "/externe/photo-tiers.jpg")
    assert external["reuse_status"] == "unknown"  # hors domaine officiel
    tracker = by_url(inv, "/tracker.gif")
    assert tracker["download_status"] == "skipped" and tracker["skip_reason"].startswith("ssrf_blocked")
    assert {e["code"] for e in result.errors} >= {"ssrf_blocked"}

    cov = inv["coverage"]
    assert cov["assets_detected"] == len(inv["assets"])
    assert cov["assets_downloaded"] + cov["assets_skipped"] == cov["assets_detected"]
    assert "ssrf_blocked" in cov["skip_reasons"]


async def test_inline_svg_logo_of_the_association(local_site, paths, settings, client):
    result = await service(paths, settings, client).build(
        [page_of(local_site, "association.html", "doc_ASSO")], make_ctx("crawl"), entity_name="A Muntagna"
    )
    logo = next(a for a in result.inventory["assets"] if a["asset_id"] == result.primary_logo_ref)
    assert logo["source_url"].endswith("#inline-svg-1") and logo["asset_type"] == "logo"
    meta = logo["detected_metadata"]
    assert meta["is_vector"] and (meta["width"], meta["height"]) == (120, 40)
    assert meta["dominant_colors"][:2] == ["#2e7d32", "#f9a825"]
    assert Path(paths.root / logo["local_path"]).read_bytes().startswith(b"<svg")


async def test_limits_size_budget_and_per_page(local_site, paths, settings, client):
    cfg = settings.config
    cfg["brand"]["assets"]["max_asset_bytes"] = 2_000  # les photos (plusieurs ko) dépassent
    cfg["limits"]["profiles"]["demo"]["crawling"]["max_assets_per_page"] = 6
    result = await service(paths, settings, client).build(
        [page_of(local_site, "hotel.html", "doc_HOTEL")], make_ctx("crawl")
    )
    inv = result.inventory
    reasons = [a["skip_reason"] or "" for a in inv["assets"] if a["download_status"] == "skipped"]
    assert any(r.startswith("taille au-delà de la limite") for r in reasons)
    over_quota = [r for r in reasons if r.startswith("limite crawling.max_assets_per_page")]
    assert over_quota and len(inv["assets"]) - len(over_quota) == 6

    cfg["brand"]["assets"]["max_asset_bytes"] = 5_000_000
    cfg["limits"]["profiles"]["demo"]["crawling"]["max_assets_per_page"] = 30
    cfg["limits"]["profiles"]["demo"]["assets"]["max_download_mb"] = 0.001  # 1 000 octets
    result = await service(paths, settings, client).build(
        [page_of(local_site, "hotel.html", "doc_HOTEL")], make_ctx("crawl")
    )
    assert "budget assets.max_download_mb atteint" in result.inventory["coverage"]["skip_reasons"]


async def test_non_media_and_corrupt_files(local_site, paths, settings, client):
    html = '<header><img src="/hotel.html" alt="page"><img src="/img/faux.png" alt="faux"></header>'
    result = await service(paths, settings, client).build(
        [AssetPage(url=f"{local_site}/x.html", document_id="doc_X", html=html)], make_ctx("crawl")
    )
    page_asset = by_url(result.inventory, "/hotel.html")
    assert page_asset["download_status"] == "skipped" and "non média" in page_asset["skip_reason"]
    corrupt = by_url(result.inventory, "/img/faux.png")
    assert corrupt["download_status"] == "downloaded" and corrupt["skip_reason"].startswith(
        "analyse impossible"
    )
    assert corrupt["local_path"].endswith(".bin")  # fichier brut conservé, jamais supprimé
    assert result.primary_logo_ref is None or result.logo_status != "found"


async def test_node_policy_is_applied(local_site, paths, settings, client):
    """Le nœud brand_extraction n'a pas `http_get` dans config/tool_policies.json : rien n'est téléchargé,
    chaque refus est tracé (le nœud qui télécharge les médias reste à décider, voir rapport P07)."""
    result = await service(paths, settings, client).build(
        [page_of(local_site, "hotel.html", "doc_HOTEL")], make_ctx("brand_extraction")
    )
    network = [a for a in result.inventory["assets"] if "#inline" not in a["source_url"]]
    assert all(a["download_status"] == "skipped" for a in network)
    assert any(a["skip_reason"].startswith("policy_denied") for a in network)
    assert result.logo_status == "found_low_quality"  # repéré dans le HTML mais pas téléchargé
