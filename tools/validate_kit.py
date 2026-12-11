"""Validation du kit : schémas, exemples, cas invalides, contraintes LLM, cohérence des enums.

Lancement (depuis la racine du kit) :
    uv run --no-project --python 3.12 --with "jsonschema[format-nongpl]" python tools/validate_kit.py

Code retour 0 si tout passe, 1 sinon. Aucune dépendance au futur code backend.
"""
from __future__ import annotations

import copy
import json
import sys
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker
from referencing import Registry, Resource

ROOT = Path(__file__).resolve().parent.parent
SCHEMAS = ROOT / "schemas"
EXAMPLES = SCHEMAS / "examples"
BASE_URI = "https://example.local/schemas/"
SCHEMA_VERSION = "2.0.0"
# Schémas dont la version a évolué depuis 2.0.0 (une ligne par évolution, voir docs/DECISIONS.md).
SCHEMA_VERSIONS = {
    "agent-result": "2.1.0",  # ADR-043 : output_type « none »
    "qa-report": "2.1.0",  # ADR-090 : sous-scores par axe (axis_scores)
    "goodbarber-sync-plan": "2.1.0",  # ADR-073 : diff lisible + propositions rejetées du sync_mapper
    "app-blueprint": "2.1.0",  # ADR-077 : bloc design (transitions, animations, formes, accueil) + detail_style
}

# Variante des exemples utilisée par le front (mode Exemples), validée avec les mêmes schémas.
DEMO_SCENARIO = ROOT / "frontend" / "src" / "data" / "demo-photos"
# Exemples qui ne sont pas dans examples/valid (le fichier de config fait office d'exemple).
EXAMPLE_OVERRIDES = {"tool-policy": ROOT / "config" / "tool_policies.json"}
# Mots-clés interdits dans les schémas destinés aux sorties structurées strictes des LLM.
LLM_FORBIDDEN_KEYWORDS = {
    "if", "then", "else", "allOf", "oneOf", "not", "const", "format", "pattern",
    "minLength", "maxLength", "minItems", "maxItems", "minimum", "maximum",
    "exclusiveMinimum", "exclusiveMaximum", "prefixItems", "patternProperties",
    "dependentRequired", "dependentSchemas", "unevaluatedProperties",
}

errors: list[str] = []
passed = 0


def ok() -> None:
    global passed
    passed += 1


def fail(msg: str) -> None:
    errors.append(msg)


def load(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def schema_name(path: Path) -> str:
    rel = path.relative_to(SCHEMAS).as_posix()
    return rel.removesuffix(".schema.json")


def collect_schemas() -> dict[str, tuple[Path, dict]]:
    out = {}
    for p in sorted(SCHEMAS.rglob("*.schema.json")):
        if "examples" in p.parts:
            continue
        out[schema_name(p)] = (p, load(p))
    return out


def build_registry(schemas) -> Registry:
    reg = Registry()
    for name, (_p, s) in schemas.items():
        reg = reg.with_resource(BASE_URI + f"{name}.schema.json", Resource.from_contents(s))
    return reg


def apply_patch(doc, ops):
    doc = copy.deepcopy(doc)
    for op in ops:
        parts = [p.replace("~1", "/").replace("~0", "~") for p in op["path"].split("/")[1:]]
        parent = doc
        for key in parts[:-1]:
            parent = parent[int(key)] if isinstance(parent, list) else parent[key]
        last = parts[-1]
        if isinstance(parent, list):
            idx = int(last) if last != "-" else len(parent)
            if op["op"] == "remove":
                parent.pop(idx)
            elif op["op"] == "add":
                parent.insert(idx, op["value"])
            else:
                parent[idx] = op["value"]
        else:
            if op["op"] == "remove":
                del parent[last]
            else:
                if op["op"] == "replace" and last not in parent:
                    raise KeyError(f"replace on missing key {op['path']}")
                parent[last] = op["value"]
    return doc


def walk(node, path=""):
    if isinstance(node, dict):
        yield path, node
        for k, v in node.items():
            yield from walk(v, f"{path}/{k}")
    elif isinstance(node, list):
        for i, v in enumerate(node):
            yield from walk(v, f"{path}[{i}]")


def check_llm_strict(name: str, schema: dict) -> None:
    for path, node in walk(schema):
        bad = LLM_FORBIDDEN_KEYWORDS & set(k for k in node.keys() if not path.endswith("/properties"))
        if bad:
            fail(f"[llm-strict] {name}{path}: mots-clés interdits {sorted(bad)}")
        t = node.get("type")
        is_object = t == "object" or (isinstance(t, list) and "object" in t)
        if is_object and "properties" in node:
            if node.get("additionalProperties") is not False:
                fail(f"[llm-strict] {name}{path}: additionalProperties doit être false")
            missing = set(node["properties"]) - set(node.get("required", []))
            if missing:
                fail(f"[llm-strict] {name}{path}: propriétés non requises {sorted(missing)} (utiliser null)")
        if is_object and "properties" not in node and path and not path.endswith("$defs"):
            fail(f"[llm-strict] {name}{path}: objet libre interdit")
    ok()


def main() -> int:
    schemas = collect_schemas()
    registry = build_registry(schemas)
    fmt = FormatChecker()
    validators = {}

    # 1. Schémas valides, $id cohérent, schema_version figée.
    for name, (path, s) in schemas.items():
        try:
            Draft202012Validator.check_schema(s)
            ok()
        except Exception as e:  # noqa: BLE001
            fail(f"[meta] {name}: {e}")
            continue
        expected_id = BASE_URI + f"{name}.schema.json"
        if s.get("$id") != expected_id:
            fail(f"[id] {name}: $id={s.get('$id')} attendu {expected_id}")
        else:
            ok()
        is_llm = name.startswith("llm/")
        if name != "common" and not is_llm:
            sv = s.get("properties", {}).get("schema_version", {})
            expected_version = SCHEMA_VERSIONS.get(name, SCHEMA_VERSION)
            if "schema_version" not in s.get("required", []) or sv.get("const") != expected_version:
                fail(f"[version] {name}: schema_version requise avec const {expected_version}")
            else:
                ok()
        if is_llm:
            check_llm_strict(name, s)
        validators[name] = Draft202012Validator(s, registry=registry, format_checker=fmt)

    # 2. Exemples valides.
    examples = {}
    for name in schemas:
        if name == "common":
            continue
        if name in EXAMPLE_OVERRIDES:
            ex_path = EXAMPLE_OVERRIDES[name]
        elif name.startswith("llm/"):
            ex_path = EXAMPLES / "llm" / f"{name.split('/', 1)[1]}.json"
        else:
            ex_path = EXAMPLES / "valid" / f"{name}.json"
        if not ex_path.exists():
            fail(f"[example] {name}: exemple manquant {ex_path.relative_to(ROOT)}")
            continue
        doc = load(ex_path)
        examples[name] = doc
        errs = sorted(validators[name].iter_errors(doc), key=lambda e: list(e.absolute_path))
        if errs:
            for e in errs[:5]:
                fail(f"[example] {name} @ /{'/'.join(map(str, e.absolute_path))}: {e.message[:160]}")
        else:
            ok()

    # 2b. Scénario de démo du front (P10G, mode Exemples de /generate) : variante des exemples, valide elle aussi.
    for ex_path in sorted(DEMO_SCENARIO.glob("*.json")):
        name = ex_path.stem
        if name not in validators:
            fail(f"[demo] {ex_path.relative_to(ROOT)}: aucun schéma {name}")
            continue
        errs = sorted(validators[name].iter_errors(load(ex_path)), key=lambda e: list(e.absolute_path))
        if errs:
            for e in errs[:5]:
                fail(f"[demo] {name} @ /{'/'.join(map(str, e.absolute_path))}: {e.message[:160]}")
        else:
            ok()

    # 3. Cas invalides : chacun doit être rejeté.
    for case in load(EXAMPLES / "invalid_cases.json")["cases"]:
        name = case["schema"]
        if name not in examples:
            fail(f"[invalid] {case['id']}: pas d'exemple de base pour {name}")
            continue
        try:
            doc = apply_patch(examples[name], case["patch"])
        except Exception as e:  # noqa: BLE001
            fail(f"[invalid] {case['id']}: patch inapplicable ({e})")
            continue
        if validators[name].is_valid(doc):
            fail(f"[invalid] {case['id']}: ACCEPTÉ alors qu'il viole « {case['rule']} »")
        else:
            ok()

    # 4. Cohérence des enums dupliqués dans les schémas LLM.
    common_defs = schemas["common"][1]["$defs"]
    pairs = [
        ("llm/llm-mobile-strategy", "SectionType", "SectionType"),
        ("llm/llm-app-architect", "SectionType", "SectionType"),
        ("llm/llm-fact-extraction", "Family", "ExtractionFamily"),
    ]
    for name, local, common in pairs:
        if schemas[name][1]["$defs"][local]["enum"] != common_defs[common]["enum"]:
            fail(f"[enum] {name}#{local} diffère de common#{common}")
        else:
            ok()

    # 5. Fichiers de config JSON lisibles.
    for p in sorted((ROOT / "config").glob("*.json")):
        try:
            load(p)
            ok()
        except Exception as e:  # noqa: BLE001
            fail(f"[config] {p.name}: JSON invalide ({e})")

    print(f"{passed} vérifications réussies, {len(errors)} échec(s).")
    for e in errors:
        print("  ✗", e)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
