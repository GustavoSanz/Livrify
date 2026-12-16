#!/usr/bin/env python3
"""
kali-a51-guard.py — Cliente de segurança para o Kali NetHunter (Galaxy A51).
Consulta o conhecimento encriptado do bina-server (AES-256-GCM) e envia scans Nmap cifrados.

Uso:
  python3 kali-a51-guard.py --fetch          # Obtém e mostra auditoria de segurança do bina-server
  python3 kali-a51-guard.py --scan           # Executa Nmap ao servidor e envia relatório encriptado
  python3 kali-a51-guard.py --guard          # Executa --scan seguido de --fetch
  python3 kali-a51-guard.py --lockdown       # Bloqueia publicações no StoppStore-Admin via A51
  python3 kali-a51-guard.py --unlock         # Desbloqueia publicações no StoppStore-Admin
"""

import argparse
import base64
import ctypes
import ctypes.util
import json
import os
import re
import subprocess
import sys
import urllib.error
import urllib.request
from datetime import datetime


def _b64u_encode(b: bytes) -> str:
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode("ascii")


def _b64u_decode(s: str) -> bytes:
    pad = "=" * (-len(s) % 4)
    return base64.urlsafe_b64decode((s + pad).encode("ascii"))


try:
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM  # type: ignore

    def encrypt_json(key: bytes, payload: dict) -> str:
        iv = os.urandom(12)
        raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        ct_tag = AESGCM(key).encrypt(iv, raw, None)
        ct, tag = ct_tag[:-16], ct_tag[-16:]
        return f"enc:v1:{_b64u_encode(iv)}:{_b64u_encode(tag)}:{_b64u_encode(ct)}"

    def decrypt_json(key: bytes, token: str) -> dict:
        parts = token.split(":")
        if len(parts) != 5 or parts[0] != "enc" or parts[1] != "v1":
            raise ValueError("Envelope inválido")
        raw = AESGCM(key).decrypt(
            _b64u_decode(parts[2]),
            _b64u_decode(parts[4]) + _b64u_decode(parts[3]),
            None,
        )
        return json.loads(raw.decode("utf-8"))

except ImportError:
    _lib_path = ctypes.util.find_library("crypto") or "libcrypto.so.3"
    _lib = ctypes.CDLL(_lib_path)
    _lib.EVP_CIPHER_CTX_new.restype = ctypes.c_void_p
    _lib.EVP_CIPHER_CTX_free.argtypes = [ctypes.c_void_p]
    _lib.EVP_aes_256_gcm.restype = ctypes.c_void_p
    _lib.EVP_EncryptInit_ex.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_char_p, ctypes.c_char_p]
    _lib.EVP_EncryptUpdate.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.POINTER(ctypes.c_int), ctypes.c_char_p, ctypes.c_int]
    _lib.EVP_EncryptFinal_ex.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.POINTER(ctypes.c_int)]
    _lib.EVP_DecryptInit_ex.argtypes = [ctypes.c_void_p, ctypes.c_void_p, ctypes.c_void_p, ctypes.c_char_p, ctypes.c_char_p]
    _lib.EVP_DecryptUpdate.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.POINTER(ctypes.c_int), ctypes.c_char_p, ctypes.c_int]
    _lib.EVP_DecryptFinal_ex.argtypes = [ctypes.c_void_p, ctypes.c_char_p, ctypes.POINTER(ctypes.c_int)]
    _lib.EVP_CIPHER_CTX_ctrl.argtypes = [ctypes.c_void_p, ctypes.c_int, ctypes.c_int, ctypes.c_void_p]

    def encrypt_json(key: bytes, payload: dict) -> str:
        iv = os.urandom(12)
        raw = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        ctx = _lib.EVP_CIPHER_CTX_new()
        try:
            _lib.EVP_EncryptInit_ex(ctx, _lib.EVP_aes_256_gcm(), None, None, None)
            _lib.EVP_CIPHER_CTX_ctrl(ctx, 0x9, 12, None)
            _lib.EVP_EncryptInit_ex(ctx, None, None, key, iv)
            out_buf = ctypes.create_string_buffer(len(raw) + 16)
            out_len = ctypes.c_int()
            _lib.EVP_EncryptUpdate(ctx, out_buf, ctypes.byref(out_len), raw, len(raw))
            ct = out_buf.raw[: out_len.value]
            fin_buf = ctypes.create_string_buffer(16)
            fin_len = ctypes.c_int()
            _lib.EVP_EncryptFinal_ex(ctx, fin_buf, ctypes.byref(fin_len))
            ct += fin_buf.raw[: fin_len.value]
            tag_buf = ctypes.create_string_buffer(16)
            _lib.EVP_CIPHER_CTX_ctrl(ctx, 0x10, 16, tag_buf)
            return f"enc:v1:{_b64u_encode(iv)}:{_b64u_encode(tag_buf.raw)}:{_b64u_encode(ct)}"
        finally:
            _lib.EVP_CIPHER_CTX_free(ctx)

    def decrypt_json(key: bytes, token: str) -> dict:
        parts = token.split(":")
        iv, tag, ct = _b64u_decode(parts[2]), _b64u_decode(parts[3]), _b64u_decode(parts[4])
        ctx = _lib.EVP_CIPHER_CTX_new()
        try:
            _lib.EVP_DecryptInit_ex(ctx, _lib.EVP_aes_256_gcm(), None, None, None)
            _lib.EVP_CIPHER_CTX_ctrl(ctx, 0x9, len(iv), None)
            _lib.EVP_DecryptInit_ex(ctx, None, None, key, iv)
            out_buf = ctypes.create_string_buffer(len(ct) + 16)
            out_len = ctypes.c_int()
            _lib.EVP_DecryptUpdate(ctx, out_buf, ctypes.byref(out_len), ct, len(ct))
            pt = out_buf.raw[: out_len.value]
            tag_buf = ctypes.create_string_buffer(tag, len(tag))
            _lib.EVP_CIPHER_CTX_ctrl(ctx, 0x11, len(tag), tag_buf)
            fin_buf = ctypes.create_string_buffer(16)
            fin_len = ctypes.c_int()
            if _lib.EVP_DecryptFinal_ex(ctx, fin_buf, ctypes.byref(fin_len)) != 1:
                raise ValueError("Tag AES-256-GCM inválida")
            return json.loads((pt + fin_buf.raw[: fin_len.value]).decode("utf-8"))
        finally:
            _lib.EVP_CIPHER_CTX_free(ctx)


def request_api(cfg: dict, path: str, method: str = "GET", body: dict | None = None, timeout: int = 15) -> dict:
    headers = {"Authorization": f"Bearer {cfg['bearer_token']}"}
    data = None
    if body is not None:
        headers["Content-Type"] = "application/json"
        data = json.dumps(body).encode("utf-8")

    last_err = None
    for base in cfg["server_urls"]:
        url = base.rstrip("/") + path
        req = urllib.request.Request(url, data=data, headers=headers, method=method)
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception as e:
            last_err = e
    raise RuntimeError(f"Falha ao contactar bina-server: {last_err}")


def fetch_knowledge(cfg: dict, aes_key: bytes):
    resp = request_api(cfg, "/api/a51/knowledge", "GET")
    info = decrypt_json(aes_key, resp["enc"])
    print("\n=== BINA-SERVER :: CONHECIMENTO DE SEGURANÇA (AES-256-GCM) ===")
    print(f"Servidor: {info.get('server')} | Timestamp: {info.get('timestamp')}")
    sys_i = info.get("system", {})
    print(f"Load: {sys_i.get('load')} | RAM: {sys_i.get('ram_used')}/{sys_i.get('ram_total')} GB")
    print("\n[Portas à escuta no host]")
    for p in info.get("listening_ports", []):
        print(f"  - {p}")
    print("\n[Auditoria de Encriptação]")
    for k, v in (info.get("encryption_audit") or {}).items():
        print(f"  - {k}: {v}")
    bk = info.get("backup", {})
    print(f"\n[Backup PostgreSQL]: {bk.get('latest')} ({bk.get('size_mb')} MB | cifrado={bk.get('encrypted')})")
    lk = info.get("lockdown") or {}
    lk_txt = f"ATIVO ({lk.get('reason') or 'Bloqueado pelo Kali A51'})" if lk.get("locked") else "DESBLOQUEADO"
    print(f"[StoppStore Lockdown]: {lk_txt}")
    print("\n[Contentores]")
    for c in info.get("containers", []):
        print(f"  - {c['name']}: {c['status']}")


def set_stoppstore_lockdown(cfg: dict, aes_key: bytes, locked: bool, reason: str = ""):
    motivo = reason.strip() or ("Bloqueio total ativado pelo Guardião Kali A51" if locked else "Desbloqueado pelo Guardião Kali A51")
    envelope = encrypt_json(aes_key, {
        "locked": bool(locked),
        "reason": motivo,
        "actor": "kali-a51-nethunter",
    })
    resp = request_api(cfg, "/api/a51/lockdown", "POST", {"enc": envelope}, timeout=40)
    ack = decrypt_json(aes_key, resp["enc"])
    estado = "SANTUÁRIO SELADO / LOCKDOWN TOTAL 🔒" if ack.get("locked") else "SANTUÁRIO DESBLOQUEADO 🔓"
    ctrs = ack.get("containers") or []
    print(f"\n[+] BinaOS: {estado} | Motivo: {ack.get('reason')} | Hora: {ack.get('updated_at')}")
    if ctrs:
        acao = "Bloqueados (Pausados)" if ack.get("locked") else "Reativados"
        print(f"    Contentores {acao}: {', '.join(ctrs)}")


def run_scan_and_report(cfg: dict, aes_key: bytes):
    target = cfg.get("target_scan_ip", "100.101.74.106")
    expected = set(int(p) for p in cfg.get("expected_tcp_ports", [22, 80, 443, 3000, 5432, 11435]))
    print(f"\n[*] A executar nmap sobre {target} ...")
    nmap_raw = subprocess.check_output(
        ["nmap", "-Pn", "-sT", "--top-ports", "100", target],
        text=True,
        timeout=60,
    )
    alerts = []
    found_ports = []
    for line in nmap_raw.splitlines():
        m = re.match(r"^(\d+)/tcp\s+(open\S*)\s+(.+)$", line.strip())
        if m:
            pnum = int(m.group(1))
            found_ports.append(pnum)
            if pnum not in expected:
                alerts.append(f"Porta inesperada aberta: {pnum}/tcp ({m.group(3).strip()})")

    envelope = encrypt_json(aes_key, {
        "source": "kali-a51-nethunter",
        "reported_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        "nmap_raw": nmap_raw,
        "alerts": alerts,
    })
    resp = request_api(cfg, "/api/a51/report", "POST", {"enc": envelope})
    ack = decrypt_json(aes_key, resp["enc"])
    print(f"[+] Relatório cifrado enviado! Guardado em {ack.get('stored')} | Portas: {ack.get('open_ports_count')} | Alertas: {ack.get('alerts_count')}")


def main():
    parser = argparse.ArgumentParser(description="Kali A51 Guarda-Costas para BinaOS")
    parser.add_argument("--config", default=os.path.join(os.path.dirname(__file__), "a51-guard-config.json"))
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument("--scan", action="store_true")
    parser.add_argument("--guard", action="store_true")
    parser.add_argument("--lockdown", action="store_true")
    parser.add_argument("--unlock", action="store_true")
    parser.add_argument("--reason", default="")
    args = parser.parse_args()

    if not os.path.isfile(args.config):
        print(f"Ficheiro de configuração não encontrado: {args.config}", file=sys.stderr)
        sys.exit(1)

    with open(args.config, "r", encoding="utf-8") as f:
        cfg = json.load(f)
    aes_key = bytes.fromhex(cfg["aes_key_hex"])

    if args.lockdown and args.unlock:
        print("Escolhe --lockdown ou --unlock (não ambos).", file=sys.stderr)
        sys.exit(1)

    if args.lockdown:
        set_stoppstore_lockdown(cfg, aes_key, True, args.reason)
    elif args.unlock:
        set_stoppstore_lockdown(cfg, aes_key, False, args.reason)

    if args.scan or args.guard:
        run_scan_and_report(cfg, aes_key)
    if args.fetch or args.guard or (not args.scan and not args.fetch and not args.lockdown and not args.unlock):
        fetch_knowledge(cfg, aes_key)


if __name__ == "__main__":
    main()
