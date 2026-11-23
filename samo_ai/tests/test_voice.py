import io
import wave

import httpx

from samo_ai.chat.engine import SamoEngine
from samo_ai.contract import UserContext
from samo_ai.tests.conftest import TASHKENT, run
from samo_ai.voice.asr import AzureASR, DeepgramASR, MockASR, to_wav
from samo_ai.voice.cache import InMemoryCache, make_key
from samo_ai.voice.streaming import SentenceSplitter, VoicePipeline, clean_for_tts
from samo_ai.voice.tts import AzureTTS, CachedTTS, MockTTS


def test_sentence_splitter_streams_sentences():
    splitter = SentenceSplitter()
    out = []
    for chunk in ["Registon is ", "a three-minute walk. It costs ", "about 3.5 dollars! Want ", "directions?"]:
        out += splitter.feed(chunk)
    assert out == ["Registon is a three-minute walk.", "It costs about 3.5 dollars!"]
    assert splitter.flush() == "Want directions?"


def test_sentence_splitter_keeps_abbreviations_and_short_bits():
    splitter = SentenceSplitter()
    assert splitter.feed("Meet Dr. Karimov at the gate. ") == ["Meet Dr. Karimov at the gate."]
    assert splitter.feed("Ok. ") == []
    assert splitter.flush() == "Ok."


def test_clean_for_tts():
    assert clean_for_tts("**Registon** is great 😍 see https://example.com") == "Registon is great see"
    assert clean_for_tts("- [Map](http://x) here") == "Map here"


def test_tts_cache_hits(settings):
    cache = InMemoryCache()
    tts = CachedTTS(MockTTS(), cache)
    first = run(tts.synthesize("Assalomu alaykum!", "uz", "v"))
    second = run(tts.synthesize("Assalomu alaykum!", "uz", "v"))
    assert first == second and cache.hits == 1
    assert cache.get(make_key("tts", "Assalomu alaykum!", "uz", "v")) == first


def test_wav_wrapping():
    wav = to_wav(b"\x00\x00" * 16000)
    with wave.open(io.BytesIO(wav)) as reader:
        assert (reader.getframerate(), reader.getnchannels(), reader.getnframes()) == (16000, 1, 16000)
    assert to_wav(wav) == wav


def pipeline(engine) -> VoicePipeline:
    return VoicePipeline(engine, engine.settings)


def test_voice_turn_end_to_end(engine):
    ctx = UserContext(session_id="v", **TASHKENT)

    async def go():
        return [e async for e in pipeline(engine).handle_audio(b"I'm hungry, where can I eat plov?", ctx, [])]

    events = run(go())
    types = [e.type for e in events]
    assert types[0] == "transcript" and types[1] == "mascot" and types[-1] == "done"
    audio = [e for e in events if e.type == "audio"]
    assert audio and all(e.lang == "en" for e in audio)
    spoken_text = " ".join(e.text for e in events if e.type == "text_delta")
    assert all(a.text.split()[0] in spoken_text for a in audio)
    done = events[-1]
    assert done.usage.tts_chars > 0 and "asr" in done.timings_ms and "first_audio" in done.timings_ms
    assert '"data":"' in audio[0].model_dump_json()  # bytes travel as base64


def test_empty_transcript_does_not_call_llm(engine):
    class ExplodingLLM:
        async def stream(self, *a, **k):
            raise AssertionError("LLM must not be called")
            yield  # pragma: no cover

    quiet = VoicePipeline(SamoEngine(engine.settings, ExplodingLLM(), engine.deps), engine.settings)

    async def go():
        return [e async for e in quiet.handle_audio(b"", UserContext(session_id="v", language="ru"), [])]

    events = run(go())
    assert [e.type for e in events] == ["mascot", "error", "audio", "done"]
    assert events[1].code == "asr_empty" and "Повторите" in events[1].message


def test_bazaar_voice_uses_uzbek_voice_for_translation(engine):
    ctx = UserContext(session_id="v", mode="translator")

    async def go():
        return [e async for e in pipeline(engine).handle_audio(b"How much is this plate?", ctx, [])]

    audio = [e for e in run(go()) if e.type == "audio"]
    assert audio and audio[0].lang == "uz" and audio[0].voice == engine.settings.tts_voice_uz


def test_mock_asr_detects_language():
    text, lang = run(MockASR().transcribe_detailed("Qancha turadi, aka?".encode(), None)).text, "uz"
    assert run(MockASR().transcribe_detailed(text.encode(), "en")).language == lang


def test_deepgram_and_azure_requests():
    seen = {}

    def deepgram(request):
        seen["dg"] = request
        return httpx.Response(200, json={"metadata": {"duration": 1.5}, "results": {"channels": [
            {"alternatives": [{"transcript": "Where is Registan?", "confidence": 0.93}]}]}})

    asr = DeepgramASR("key", client=httpx.AsyncClient(transport=httpx.MockTransport(deepgram)))
    result = run(asr.transcribe_detailed(b"\x00\x00" * 100, "en"))
    assert result.text == "Where is Registan?" and result.confidence == 0.93 and result.seconds == 1.5
    assert seen["dg"].headers["authorization"] == "Token key" and "language=en" in str(seen["dg"].url)

    def azure_stt(request):
        seen["az"] = request
        return httpx.Response(200, json={"RecognitionStatus": "Success", "Duration": 20_000_000,
                                         "NBest": [{"Display": "Qancha turadi?", "Confidence": 0.81}]})

    result = run(AzureASR("k", "westeurope", client=httpx.AsyncClient(transport=httpx.MockTransport(azure_stt)))
                 .transcribe_detailed(b"\x00\x00" * 100, "uz"))
    assert result.text == "Qancha turadi?" and result.seconds == 2.0
    assert "language=uz-UZ" in str(seen["az"].url) and seen["az"].content[:4] == b"RIFF"

    def azure_tts(request):
        seen["tts"] = request.content.decode()
        return httpx.Response(200, content=b"mp3")

    audio = run(AzureTTS("k", "westeurope", client=httpx.AsyncClient(transport=httpx.MockTransport(azure_tts)))
                .synthesize("Narxi <qancha>?", "uz", "uz-UZ-SardorNeural"))
    assert audio == b"mp3" and "uz-UZ-SardorNeural" in seen["tts"] and "&lt;qancha&gt;" in seen["tts"]
