import base64
import io
import json
import os
import re
import sys
import unicodedata
import wave
from collections import OrderedDict

if hasattr(sys.stdin, "reconfigure"):
    sys.stdin.reconfigure(encoding="utf-8", errors="replace")
if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")

from piper_tts import PiperVoice, SynthesisConfig

VOZES_CACHE: OrderedDict[str, PiperVoice] = OrderedDict()
MAX_VOZES_EM_RAM = 2


def limpar_texto_para_tts(texto: str) -> str:
    norm = unicodedata.normalize("NFC", texto or "")
    norm = (
        norm.replace("\u200b", "")
        .replace("\ufeff", "")
        .replace("“", '"')
        .replace("”", '"')
        .replace("«", '"')
        .replace("»", '"')
        .replace("’", "'")
        .replace("‘", "'")
        .replace("—", ", ")
        .replace("–", ", ")
    )
    norm = re.sub(r"\s+", " ", norm).strip()
    return norm


def obter_voz(modelo_path: str) -> PiperVoice:
    if modelo_path in VOZES_CACHE:
        VOZES_CACHE.move_to_end(modelo_path)
        return VOZES_CACHE[modelo_path]

    voz = PiperVoice.load(modelo_path)
    VOZES_CACHE[modelo_path] = voz
    while len(VOZES_CACHE) > MAX_VOZES_EM_RAM:
        VOZES_CACHE.popitem(last=False)
    return voz


def sintetizar(modelo_path: str, texto: str, length_scale: float) -> str:
    voz = obter_voz(modelo_path)
    texto_limpo = limpar_texto_para_tts(texto)
    if not texto_limpo:
        raise ValueError("Texto vazio após normalização.")

    buf = io.BytesIO()
    cfg = SynthesisConfig(length_scale=length_scale)
    with wave.open(buf, "wb") as wav_file:
        voz.synthesize_wav(texto_limpo, wav_file, syn_config=cfg)
    return base64.b64encode(buf.getvalue()).decode("ascii")


def main() -> None:
    for linha in sys.stdin:
        linha = linha.strip()
        if not linha:
            continue
        req_id = ""
        try:
            pedido = json.loads(linha)
            req_id = str(pedido.get("id", ""))
            modelo = str(pedido.get("model", ""))
            texto = str(pedido.get("text", ""))
            length_scale = float(pedido.get("lengthScale", 1.0))
            audio_b64 = sintetizar(modelo, texto, length_scale)
            resp = {"id": req_id, "ok": True, "audioBase64": audio_b64}
        except Exception as exc:
            resp = {"id": req_id, "ok": False, "error": str(exc)}

        sys.stdout.write(json.dumps(resp, ensure_ascii=True) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
