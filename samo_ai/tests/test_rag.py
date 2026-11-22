from samo_ai.knowledge.rag import KnowledgeBase, chunk_section
from samo_ai.contract import UserContext
from samo_ai.llm.client import ToolCall
from samo_ai.tests.conftest import run
from samo_ai.tools.registry import ToolContext, ToolRegistry


def kb(settings) -> KnowledgeBase:
    return KnowledgeBase.load(settings.knowledge_dir)


def test_docs_load_with_metadata(settings):
    base = kb(settings)
    ids = {doc.id for doc in base.docs}
    assert {"registan", "gur-emir", "shah-i-zinda", "bibi-khanym", "chorsu-bazaar"} <= ids
    assert all(chunk.vector for chunk in base.chunks)


def test_landmark_names_resolve_in_any_script(settings):
    base = kb(settings)
    for name in ("Registan", "Registon", "Регистан", "registan square"):
        assert base.resolve(name) == "registan", name
    assert base.resolve("Шахи-Зинда") == "shah-i-zinda"
    assert base.resolve("Eiffel Tower") is None


def test_search_prefers_guest_language(settings):
    base = kb(settings)
    hits = base.search("Registan history", doc_id="registan", language="ru")
    assert hits and all(chunk.lang == "ru" for _, chunk in hits)
    hits = base.search("Gur-e-Amir", doc_id="gur-emir", language="uz")
    assert hits and hits[0][1].lang == "en"  # falls back to English


def test_open_search_finds_relevant_and_rejects_unrelated(settings):
    base = kb(settings)
    hits = base.search("Who is buried in the mausoleum of Timur?")
    assert hits and hits[0][1].doc_id == "gur-emir"
    assert base.search("Eiffel Tower in Paris built by Gustave Eiffel") == []


def test_tool_says_no_data(engine):
    ctx = ToolContext(ctx=UserContext(session_id="t"), deps=engine.deps, language="en")
    outcome = run(ToolRegistry().run(ToolCall("1", "get_landmark_info", {"landmark": "Eiffel Tower"}), ctx))
    assert outcome.result["result"] == "no data"
    outcome = run(ToolRegistry().run(ToolCall("2", "get_landmark_info", {"landmark": "Registan", "question": "when built"}), ctx))
    assert outcome.result["chunks"] and outcome.result["sources"]


def test_require_verified_skips_unverified_docs(settings):
    docs = KnowledgeBase.load(settings.knowledge_dir, require_verified=True).docs
    assert docs and all(doc.verified for doc in docs)
    assert len(docs) < len(KnowledgeBase.load(settings.knowledge_dir).docs)


def test_long_sections_are_chunked_with_overlap():
    pieces = chunk_section(" ".join(f"w{i}" for i in range(700)))
    assert len(pieces) == 3
    assert pieces[0].split()[-1] in pieces[1].split()
