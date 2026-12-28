"""The catalogue of a section: its categories, its showcase and a card per page.

The converters (notebooks.py, gallery.py) write ``docs/.cache/catalog/<section>.json``; ``defineDocs``
(lib/catalog.ts) reads it for the sidebar, the showcase page and the home page.

The subdirectories of the sources are the categories, and ``showcase`` is a special one: its pages are
the showcase, not tutorials, and its own subdirectories are the categories of the showcase page. The
order, the labels and the descriptions come from ``"groups"`` in the tool's entry of
``docs/package.json``, keyed by the directory; the others follow alphabetically, named after it::

    "groups": {
        "showcase/fluids": { "label": "Fluids", "lead": true },
        "meshes": { "label": "Meshes", "description": "Patches, regridding and halos." }
    }

The home page's wall shows the pages of a category with ``"lead": true`` before the others.
"""

from __future__ import annotations

import json
import re
from pathlib import Path

SHOWCASE = "showcase"


def group_key(source: Path, path: Path) -> str:
    """The category of a file: its top directory below ``source``, two levels in the showcase."""
    parts = path.relative_to(source).parts[:-1]
    return "/".join(parts[: 2 if parts[:1] == (SHOWCASE,) else 1])


def is_showcase(key: str) -> bool:
    return key.split("/")[0] == SHOWCASE


def label_of(key: str, groups: dict) -> str:
    """The heading of a category; empty for the files outside every directory."""
    if label := (groups.get(key) or {}).get("label"):
        return label
    if key in ("", SHOWCASE):
        return ""
    return re.sub(r"[-_]+", " ", key.split("/")[-1]).strip().capitalize()


def sort_key(groups: dict):
    """Sorts category keys: the ungrouped files, those of ``groups`` in its order, the rest by name."""
    order = {key: index for index, key in enumerate(groups)}
    return lambda key: (key not in ("", SHOWCASE), order.get(key, len(order)), key)


def group_info(cards: list[dict], groups: dict) -> list[dict]:
    """The categories of ``cards`` (which have a ``key``), in order."""
    return [
        {
            "key": key,
            "label": label_of(key, groups),
            "description": (groups.get(key) or {}).get("description", ""),
            **({"lead": True} if (groups.get(key) or {}).get("lead") else {}),
        }
        for key in sorted({card["key"] for card in cards}, key=sort_key(groups))
    ]


def catalog_file(docs: Path, section: str) -> Path:
    return docs / ".cache" / "catalog" / f"{section.replace('/', '-')}.json"


def write_catalog(docs: Path, section: str, cards: list[dict], groups: dict) -> None:
    """Write the catalogue of a section; ``cards`` in the order of the pages."""
    unknown = set(groups) - {card["key"] for card in cards} - {SHOWCASE}
    if unknown:
        print(f"[catalog] {section}: no pages in {', '.join(sorted(unknown))}")
    path = catalog_file(docs, section)
    path.parent.mkdir(parents=True, exist_ok=True)
    catalog = {
        "section": section,
        # the lede of the showcase page
        "showcase": (groups.get(SHOWCASE) or {}).get("description", ""),
        "groups": group_info(cards, groups),
        "items": cards,
    }
    path.write_text(json.dumps(catalog, ensure_ascii=False, indent=1))
