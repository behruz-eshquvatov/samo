import pytest

from samo_ai.config import ConfigError, load_settings
from samo_ai.eval import hallucinated_numbers, load_cases, undisclosed_partner


def test_mock_needs_no_keys():
    settings = load_settings({})
    assert settings.llm_provider == "mock" and settings.llm_model == "claude-haiku-5-5"


def test_fail_fast_with_clear_messages():
    with pytest.raises(ConfigError) as error:
        load_settings({"LLM_PROVIDER": "anthropic", "TTS_PROVIDER": "elevenlabs", "ROUTING_PROVIDER": "osrm"})
    message = str(error.value)
    assert "LLM_API_KEY" in message and "ELEVENLABS_API_KEY" in message and "OSRM_WALKING_URL" in message
    with pytest.raises(ConfigError, match="not one of"):
        load_settings({"LLM_PROVIDER": "google"})


def test_real_configs_validate():
    assert load_settings({"LLM_PROVIDER": "anthropic", "LLM_API_KEY": "sk-test"}).llm_model_fast == "claude-haiku-5-5"
    ollama = load_settings({"LLM_PROVIDER": "openai_compat", "LLM_BASE_URL": "http://localhost:11434/v1", "LLM_MODEL": "qwen3:8b"})
    assert ollama.llm_model_fast == "qwen3:8b"


def test_secrets_are_not_in_repr():
    settings = load_settings({"LLM_PROVIDER": "anthropic", "LLM_API_KEY": "sk-secret-123"})
    assert "sk-secret-123" not in repr(settings)


def test_question_file_has_enough_valid_cases():
    cases = load_cases()
    assert len(cases) >= 100
    ids = [case["id"] for case in cases]
    assert len(ids) == len(set(ids))
    allowed = {"id", "question", "language", "mode", "expected_tools", "expected_outfit", "must_include",
               "must_not_include", "lat", "lng", "heading", "hour", "expect_events", "forbid_stop_categories",
               "plan_first", "expect_error", "repeat", "history"}
    for case in cases:
        assert set(case) <= allowed, case["id"]
        assert case.get("mode", "assistant") in {"assistant", "onboarding", "translator"}
    assert {case.get("language") for case in cases} >= {"en", "ru", "uz"}


def test_eval_checks():
    assert hallucinated_numbers("It costs 90,000 soum", "price?", ['{"avg_price_uzs": 60000}']) == [90000]
    assert hallucinated_numbers("About 12 minutes", "how far", ['{"duration_min": 12}']) == []
    assert hallucinated_numbers("Call 103 now", "help", []) == []
    assert undisclosed_partner("Try Chustiy Chaikhana.", ["Chustiy Chaikhana (sample partner)"], "en")
    assert not undisclosed_partner("Our partner Chustiy Chaikhana is close.", ["Chustiy Chaikhana (sample partner)"], "en")
