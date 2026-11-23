"""Retrieval over human-written Markdown files in `knowledge/docs/`.

One file per place and language, with YAML front matter (id, name, city, lat, lng, lang,
aliases, sources, verified). Files are chunked by section, embedded, and searched by cosine
similarity. The LLM never writes this content; it only reads it.

Embeddings: `hashing` (built in, character n-grams, works offline in any script) or any
sentence-transformers model such as `BAAI/bge-m3` when that package is installed. The vector
store is in memory; at a few hundred chunks a linear scan is faster than any index.
"""

from __future__ import annotations

import logging
import math
import re
import zlib
from dataclasses import dataclass, field
from pathlib import Path
from typing import Protocol

import yaml

from samo_ai.nlp.bearing import haversine_m
from samo_ai.nlp.language import words
from samo_ai.nlp.normalize import cyrillic_to_latin, normalize_apostrophes

logger = logging.getLogger(__name__)
CHUNK_WORDS = 300  # roughly 400 tokens
OVERLAP_WORDS = 40


@dataclass
class KnowledgeDoc:
    id: str
    name: str
    city: str
    lat: float | None  # None when the source has no coordinates
    lng: float | None
    lang: str
    aliases: list[str]
    sources: list[str]
    verified: bool
    sections: dict[str, str]


@dataclass
class Chunk:
    doc_id: str
    lang: str
    section: str
    text: str
    vector: list[float] = field(default_factory=list)


class Embedder(Protocol):
    def embed(self, texts: list[str]) -> list[list[float]]: ...


def _normalize(vector: list[float]) -> list[float]:
    norm = math.sqrt(sum(v * v for v in vector)) or 1.0
    return [v / norm for v in vector]


class HashingEmbedder:
    """Character 3–5-gram hashing. Lexical, multilingual, free and deterministic.

    Cyrillic is transliterated first so 'Регистан' and 'Registan' share n-grams.
    """

    def __init__(self, dims: int = 2048) -> None:
        self.dims = dims

    def embed(self, texts: list[str]) -> list[list[float]]:
        vectors = []
        for text in texts:
            vector = [0.0] * self.dims
            normalized = " " + " ".join(words(cyrillic_to_latin(normalize_apostrophes(text)))) + " "
            for size in (3, 4, 5):
                for i in range(len(normalized) - size + 1):
                    gram = normalized[i : i + size]
                    bucket = zlib.crc32(gram.encode("utf-8"))
                    vector[bucket % self.dims] += 1.0 if (bucket >> 20) & 1 else -1.0
            vectors.append(_normalize(vector))
        return vectors


class SentenceTransformerEmbedder:
    """A multilingual neural model (e.g. BAAI/bge-m3, intfloat/multilingual-e5-base)."""

    def __init__(self, model_name: str) -> None:
        try:
            from sentence_transformers import SentenceTransformer
        except ImportError as error:  # optional dependency
            raise RuntimeError(
                f"EMBEDDING_MODEL={model_name} needs `pip install sentence-transformers`"
            ) from error
        self._model = SentenceTransformer(model_name)

    def embed(self, texts: list[str]) -> list[list[float]]:
        return [list(map(float, v)) for v in self._model.encode(texts, normalize_embeddings=True)]


def build_embedder(model_name: str) -> Embedder:
    return HashingEmbedder() if model_name == "hashing" else SentenceTransformerEmbedder(model_name)


def default_min_score(model_name: str) -> float:
    """'No data' threshold. Hashing scores run lower than neural ones."""
    return 0.12 if model_name == "hashing" else 0.45


def parse_doc(path: Path) -> KnowledgeDoc:
    raw = path.read_text(encoding="utf-8")
    match = re.match(r"^---\s*\n(.*?)\n---\s*\n(.*)$", raw, flags=re.DOTALL)
    if not match:
        raise ValueError(f"{path.name}: missing front matter")
    meta = yaml.safe_load(match.group(1)) or {}
    sections: dict[str, str] = {}
    current = "Overview"
    for line in match.group(2).splitlines():
        heading = re.match(r"^##\s+(.+)$", line)
        if heading:
            current = heading.group(1).strip()
            continue
        if line.startswith("# "):
            continue
        sections[current] = (sections.get(current, "") + "\n" + line).strip()
    return KnowledgeDoc(
        id=str(meta["id"]),
        name=str(meta["name"]),
        city=str(meta.get("city", "")),
        lat=float(meta["lat"]) if meta.get("lat") is not None else None,
        lng=float(meta["lng"]) if meta.get("lng") is not None else None,
        lang=str(meta.get("lang", "en")),
        aliases=[str(alias) for alias in meta.get("aliases", [])],
        sources=[str(source) for source in meta.get("sources", [])],
        verified=bool(meta.get("verified", False)),
        sections={name: text for name, text in sections.items() if text},
    )


def chunk_section(text: str) -> list[str]:
    """Split long sections into ~300-word pieces with a small overlap."""
    tokens = text.split()
    if len(tokens) <= CHUNK_WORDS:
        return [text]
    pieces = []
    for start in range(0, len(tokens), CHUNK_WORDS - OVERLAP_WORDS):
        pieces.append(" ".join(tokens[start : start + CHUNK_WORDS]))
        if start + CHUNK_WORDS >= len(tokens):
            break
    return pieces


def _alias_key(text: str) -> str:
    return " ".join(words(cyrillic_to_latin(normalize_apostrophes(text)).replace("-", " ")))


class KnowledgeBase:
    def __init__(self, docs: list[KnowledgeDoc], embedder: Embedder, min_score: float) -> None:
        self.docs = docs
        self.embedder = embedder
        self.min_score = min_score
        self.chunks: list[Chunk] = []
        for doc in docs:
            for section, text in doc.sections.items():
                for piece in chunk_section(text):
                    self.chunks.append(Chunk(doc.id, doc.lang, section, piece))
        names = {doc.id: doc.name for doc in docs}
        # The name and section are embedded with the text so "Registan history" finds it.
        embed_texts = [f"{names[c.doc_id]}. {c.section}. {c.text}" for c in self.chunks]
        vectors = embedder.embed(embed_texts) if self.chunks else []
        for chunk, vector in zip(self.chunks, vectors, strict=True):
            chunk.vector = vector
        self._aliases: dict[str, str] = {}
        for doc in docs:
            for alias in [doc.id, doc.name, *doc.aliases]:
                self._aliases[_alias_key(alias)] = doc.id

    @classmethod
    def load(cls, directory: Path, *, embedding_model: str = "hashing", min_score: float | None = None,
             require_verified: bool = False) -> KnowledgeBase:
        docs = []
        for path in sorted(directory.glob("*.??.md")):  # <id>.<lang>.md
            try:
                doc = parse_doc(path)
            except (ValueError, KeyError, yaml.YAMLError) as error:
                logger.error("skipping knowledge file %s: %s", path.name, error)
                continue
            if require_verified and not doc.verified:
                continue
            docs.append(doc)
        threshold = min_score if min_score is not None else default_min_score(embedding_model)
        return cls(docs, build_embedder(embedding_model), threshold)

    def resolve(self, name: str) -> str | None:
        """Landmark name or alias in any supported script → doc id."""
        key = _alias_key(name)
        if key in self._aliases:
            return self._aliases[key]
        for alias, doc_id in self._aliases.items():
            if alias and (alias in key or key in alias) and min(len(alias), len(key)) >= 5:
                return doc_id
        return None

    def doc(self, doc_id: str, language: str) -> KnowledgeDoc | None:
        """The doc in the guest's language, falling back to English, then any language."""
        matches = [doc for doc in self.docs if doc.id == doc_id]
        for lang in (language, "en"):
            for doc in matches:
                if doc.lang == lang:
                    return doc
        return matches[0] if matches else None

    def search(self, query: str, *, doc_id: str | None = None, language: str = "en", k: int = 4) -> list[tuple[float, Chunk]]:
        """Top-k chunks by cosine similarity, in the guest's language when available."""
        candidates = [chunk for chunk in self.chunks if doc_id is None or chunk.doc_id == doc_id]
        if doc_id:
            preferred = self.doc(doc_id, language)
            if preferred:
                candidates = [chunk for chunk in candidates if chunk.lang == preferred.lang]
        if not candidates:
            return []
        query_vector = self.embedder.embed([query])[0]
        scored = [(sum(a * b for a, b in zip(query_vector, chunk.vector, strict=True)), chunk) for chunk in candidates]
        scored.sort(key=lambda item: item[0], reverse=True)
        if doc_id is None:
            scored = [item for item in scored if item[0] >= self.min_score]
        return scored[:k]

    def nearest(self, lat: float, lng: float, radius_m: float) -> tuple[KnowledgeDoc, float] | None:
        best: tuple[KnowledgeDoc, float] | None = None
        seen: set[str] = set()
        for doc in self.docs:
            if doc.id in seen or doc.lat is None or doc.lng is None:
                continue
            seen.add(doc.id)
            distance = haversine_m(lat, lng, doc.lat, doc.lng)
            if distance <= radius_m and (best is None or distance < best[1]):
                best = (doc, distance)
        return best

    def story(self, doc: KnowledgeDoc) -> str | None:
        return doc.sections.get("Story")

    def story_doc(self, doc_id: str, language: str) -> KnowledgeDoc | None:
        """The doc whose `Story` is read aloud: the guest's language, then English, then any."""
        matches = [doc for doc in self.docs if doc.id == doc_id and self.story(doc)]
        for lang in (language, "en"):
            for doc in matches:
                if doc.lang == lang:
                    return doc
        return matches[0] if matches else None
