"""Normalizer (P06) : valeur telle qu'écrite → `normalized_value` comparable, par règles déterministes.

phone → E.164 (France par défaut) ; email → minuscules ; url → absolue ; money → Money ; date → ISO ;
opening_hours → liste d'OpeningHoursSpec ; address → Address (code postal + ville repérés) ; texte court →
forme canonique (minuscules, sans accents ni ponctuation) pour le dédoublonnage. Valeur non reconnue ⇒ None
(le fait reste valable, il n'est simplement pas normalisé).
"""

from __future__ import annotations

import re
import unicodedata
from typing import Any
from urllib.parse import urljoin

_MONTHS = {
    "janvier": 1, "fevrier": 2, "mars": 3, "avril": 4, "mai": 5, "juin": 6, "juillet": 7, "aout": 8,
    "septembre": 9, "octobre": 10, "novembre": 11, "decembre": 12,
}  # fmt: skip
_DAYS = {"lundi": "mo", "mardi": "tu", "mercredi": "we", "jeudi": "th", "vendredi": "fr", "samedi": "sa",
         "dimanche": "su", "monday": "mo", "tuesday": "tu", "wednesday": "we", "thursday": "th",
         "friday": "fr", "saturday": "sa", "sunday": "su"}  # fmt: skip
_ORDER = ["mo", "tu", "we", "th", "fr", "sa", "su"]
_CURRENCY = {"€": "EUR", "eur": "EUR", "euro": "EUR", "euros": "EUR", "$": "USD", "usd": "USD", "£": "GBP",
             "gbp": "GBP", "chf": "CHF"}  # fmt: skip
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[a-z]{2,}$", re.I)
_TIME = r"(\d{1,2})\s*(?:h|:|H)\s*(\d{2})?"


def ascii_lower(text: str) -> str:
    return unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()


def canonical_text(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", ascii_lower(text)).strip()


def phone(value: str, country: str = "FR") -> str | None:
    raw = value.strip()
    digits = re.sub(r"[^\d+]", "", raw.replace("(0)", ""))
    if digits.startswith("00"):
        digits = "+" + digits[2:]
    if digits.startswith("+"):
        rest = re.sub(r"\D", "", digits)
        return "+" + rest if 8 <= len(rest) <= 15 else None
    if country == "FR" and re.fullmatch(r"0[1-9]\d{8}", digits):
        return "+33" + digits[1:]
    return None


def email(value: str) -> str | None:
    cleaned = value.strip().removeprefix("mailto:").split("?")[0].lower()
    return cleaned if _EMAIL.match(cleaned) else None


def url(value: str, base: str | None = None) -> str | None:
    cleaned = value.strip()
    if cleaned.startswith(("http://", "https://")):
        return cleaned
    if base and cleaned.startswith(("/", "./")):
        return urljoin(base, cleaned)
    if re.match(r"^(www\.)?[a-z0-9-]+(\.[a-z0-9-]+)+(/.*)?$", cleaned, re.I):
        return "https://" + cleaned
    return None


def money(value: str, unit: str | None = None) -> dict[str, Any] | None:
    text = ascii_lower(value.replace("€", " € ").replace("$", " $ ").replace("£", " £ "))
    match = re.search(r"(\d[\d\s.]*(?:,\d{1,2})?|\d+(?:\.\d{1,2})?)", text)
    if not match:
        return None
    number = match.group(1).replace(" ", "").replace(" ", "")
    if "," in number:
        number = number.replace(".", "").replace(",", ".")
    elif number.count(".") > 1 or re.search(r"\.\d{3}$", number):
        number = number.replace(".", "")
    try:
        amount = float(number)
    except ValueError:
        return None
    currency = None
    for token in re.findall(r"€|\$|£|[a-z]+", value.lower()):
        currency = _CURRENCY.get(token) or currency
    if currency is None and unit:
        currency = _CURRENCY.get(unit.strip().lower()) or (unit if re.fullmatch(r"[A-Z]{3}", unit) else None)
    if currency is None:
        return None
    words = re.sub(r"(euros?|eur|usd|gbp|chf|ttc)", "", text)
    conditions = value.strip() if re.search(r"[a-z]{3,}", words) else None
    return {"amount": amount, "currency": currency, "conditions": conditions}


def date(value: str) -> str | None:
    text = ascii_lower(value).replace("1er", "1")
    if m := re.search(r"\b(\d{4})-(\d{2})-(\d{2})\b", text):
        return m.group(0)
    if m := re.search(r"\b(\d{1,2})[/.](\d{1,2})[/.](\d{4})\b", text):
        day, month, year = int(m.group(1)), int(m.group(2)), int(m.group(3))
    elif m := re.search(r"\b(\d{1,2})\s+(" + "|".join(_MONTHS) + r")\s+(\d{4})\b", text):
        day, month, year = int(m.group(1)), _MONTHS[m.group(2)], int(m.group(3))
    else:
        return None
    if not (1 <= day <= 31 and 1 <= month <= 12):
        return None
    return f"{year:04d}-{month:02d}-{day:02d}"


def _days(text: str) -> list[str]:
    names = "|".join(_DAYS)
    if m := re.search(rf"\b(?:du\s+)?({names})\s+(?:au|a|-|–)\s+({names})\b", text):
        a, b = _ORDER.index(_DAYS[m.group(1)]), _ORDER.index(_DAYS[m.group(2)])
        return _ORDER[a : b + 1] if a <= b else _ORDER[a:] + _ORDER[: b + 1]
    found = [_DAYS[d] for d in re.findall(rf"\b({names})s?\b", text)]
    if "tous les jours" in text or "7j/7" in text or "7/7" in text:
        return list(_ORDER)
    return list(dict.fromkeys(found))


def opening_hours(value: str) -> list[dict[str, Any]] | None:
    text = ascii_lower(value)
    days = _days(text)
    ranges = re.findall(_TIME + r"\s*(?:a|-|–|jusqu'a)\s*" + _TIME, text)
    if not days or not ranges:
        return None
    specs = []
    for h1, m1, h2, m2 in ranges:
        opens, closes = f"{int(h1):02d}:{int(m1 or 0):02d}", f"{int(h2):02d}:{int(m2 or 0):02d}"
        if int(h1) > 23 or int(h2) > 24:
            return None
        specs.append({"days": days, "opens": opens, "closes": closes})
    return specs


def address(value: str) -> dict[str, Any] | None:
    m = re.search(r"\b(\d{5})\s+([A-Za-zÀ-ÿ' -]{2,})", value)
    if not m:
        return None
    street = value[: m.start()].strip(" ,-") or None
    return {
        "street": street,
        "postal_code": m.group(1),
        "city": m.group(2).strip(" ,-").split(",")[0].strip() or None,
        "region": None,
        "country": "FR",
        "formatted": value.strip(),
    }


def normalize(
    value: Any, value_type: str, *, unit: str | None = None, base_url: str | None = None, country: str = "FR"
) -> Any:
    if not isinstance(value, str) or not value.strip():
        return None
    if value_type == "phone":
        return phone(value, country)
    if value_type == "email":
        return email(value)
    if value_type == "url":
        return url(value, base_url)
    if value_type == "money":
        return money(value, unit)
    if value_type in ("date", "datetime"):
        return date(value)
    if value_type == "opening_hours":
        return opening_hours(value)
    if value_type == "address":
        return address(value)
    if value_type in ("text", "list") and len(value) <= 300:
        return canonical_text(value) or None
    return None
