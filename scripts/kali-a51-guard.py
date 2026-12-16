#!/usr/bin/env python3
"""
kali-a51-guard.py — Cliente de segurança para o Kali NetHunter (Galaxy A51).
Consulta o conhecimento encriptado do bina-server (AES-256-GCM) e envia scans Nmap cifrados.

Uso:
  python3 kali-a51-guard.py --fetch          # Obtém e mostra auditoria de segurança do bina-server
  python3 kali-a51-guard.py --scan           # Executa Nmap ao servidor e envia relatório encriptado
  python3 kali-a51-guard.py --guard          # Executa --scan seguido de --fetch
  python3 kali-a51-guard.py --lockdown       # Bloqueia tudo (sites + contentores + StoppStore)
  python3 kali-a51-guard.py --unlock         # Pede aprovação biométrica no Nothing Phone para desbloquear
  python3 kali-a51-guard.py --pair-phone     # Gera link único para registar biometria do Nothing Phone
"""

import argparse
import base64
import ctypes
import ctypes.util
import hashlib
import html
import http.server
import json
import os
import re
import socketserver
import subprocess
import sys
import threading
import time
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
    if locked:
        envelope = encrypt_json(aes_key, {
            "locked": True,
            "reason": motivo,
            "actor": "kali-a51-nethunter",
        })
        resp = request_api(cfg, "/api/a51/lockdown", "POST", {"enc": envelope}, timeout=40)
        ack = decrypt_json(aes_key, resp["enc"])
        ctrs = ack.get("containers") or []
        print(f"\n[+] BinaOS: SANTUÁRIO SELADO / LOCKDOWN TOTAL 🔒 | Motivo: {ack.get('reason')} | Hora: {ack.get('updated_at')}")
        if ctrs:
            print(f"    Contentores Bloqueados (Pausados): {', '.join(ctrs)}")
        return

    envelope = encrypt_json(aes_key, {"reason": motivo, "actor": "kali-a51-nethunter"})
    resp = request_api(cfg, "/api/a51/unlock-request", "POST", {"enc": envelope}, timeout=40)
    ack = decrypt_json(aes_key, resp["enc"])
    if not ack.get("biometric_required"):
        ctrs = ack.get("containers") or []
        print(f"\n[+] BinaOS: SANTUÁRIO DESBLOQUEADO 🔓 | Motivo: {ack.get('reason')} | Hora: {ack.get('updated_at')}")
        if ctrs:
            print(f"    Contentores Reativados: {', '.join(ctrs)}")
        return

    unlock_url = ack.get("unlock_url") or "https://bina-server.taila8ef3d.ts.net/a51-sec/unlock"
    push_info = ack.get("push") if isinstance(ack.get("push"), dict) else {}
    print("\n[*] Biometria obrigatória no Nothing Phone para levantar o Véu!")
    if int(push_info.get("sent") or 0) > 0:
        print(f"[+] Notificação Push enviada para o Nothing Phone ({push_info.get('sent')}/{push_info.get('total')})!")
    elif int(push_info.get("total") or 0) == 0:
        print("[!] Notificações Push ainda não ativadas no Nothing Phone — abre o link abaixo e toca em 'Ativar Notificações neste Telemóvel'.")
    else:
        errs = "; ".join(push_info.get("errors") or [])
        print(f"[!] Aviso Push: {errs or 'não foi possível entregar a notificação'}")
    print(f"[*] Link direto no Nothing Phone:\n    {unlock_url}")
    print("[*] A aguardar a tua impressão digital (até 180s)...")
    for _ in range(120):
        time.sleep(1.5)
        pub = _probe_public_status(cfg)
        if pub is not None and not (pub.get("lockdown") or {}).get("locked"):
            lk = pub.get("lockdown") or {}
            print(f"\n[+] Biometria confirmada pelo Nothing Phone — SANTUÁRIO DESBLOQUEADO 🔓 ({lk.get('updated_at')})!")
            return
    print("\n[!] Tempo esgotado (180s) a aguardar confirmação biométrica no Nothing Phone.", file=sys.stderr)
    sys.exit(1)


def pair_nothing_phone(cfg: dict, aes_key: bytes, label: str = ""):
    envelope = encrypt_json(aes_key, {"label": label.strip() or "Nothing Phone (Gustavo)"})
    resp = request_api(cfg, "/api/a51/webauthn/pair-token", "POST", {"enc": envelope}, timeout=12)
    ack = decrypt_json(aes_key, resp["enc"])
    url = f"https://bina-server.taila8ef3d.ts.net/a51-sec/passkey?pair={ack['pair_token']}"
    print("\n[+] Link único de emparelhamento biométrico (válido por 15 min):")
    print(f"    {url}\n")
    print("Abre esse link no Chrome do teu Nothing Phone e confirma com a impressão digital.")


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
    return found_ports, alerts, ack


def _vault_paths(config_path: str) -> tuple[str, str, str]:
    base = os.path.join(os.path.dirname(os.path.abspath(config_path)), "vault")
    bdir = os.path.join(base, "backups")
    os.makedirs(bdir, mode=0o700, exist_ok=True)
    try:
        os.chmod(base, 0o700)
        os.chmod(bdir, 0o700)
    except OSError:
        pass
    return base, bdir, os.path.join(base, "state.enc")


def load_vault_state(aes_key: bytes, config_path: str) -> dict:
    _, _, st_path = _vault_paths(config_path)
    if os.path.isfile(st_path):
        try:
            with open(st_path, "r", encoding="utf-8") as f:
                return decrypt_json(aes_key, f.read().strip())
        except Exception:
            pass
    return {
        "server_was_offline": False,
        "offline_since": None,
        "last_online_at": None,
        "last_backup": None,
        "last_backup_sync_ts": 0,
        "github_status": "Não verificado",
        "github_alert": None,
        "trusted_stoppstore": None,
        "events": [],
    }


def save_vault_state(aes_key: bytes, config_path: str, state: dict):
    _, _, st_path = _vault_paths(config_path)
    events = list(state.get("events") or [])[-25:]
    state["events"] = events
    tmp = st_path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(encrypt_json(aes_key, state))
    try:
        os.chmod(tmp, 0o600)
    except OSError:
        pass
    os.replace(tmp, st_path)


def add_event(state: dict, msg: str):
    ts = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    events = list(state.get("events") or [])
    events.append(f"[{ts}] {msg}")
    state["events"] = events[-25:]


def sync_vault(cfg: dict, aes_key: bytes, config_path: str, state: dict | None = None) -> dict:
    st = state if state is not None else load_vault_state(aes_key, config_path)
    _, bdir, _ = _vault_paths(config_path)

    resp_k = request_api(cfg, "/api/a51/knowledge", "GET", timeout=12)
    info = decrypt_json(aes_key, resp_k["enc"])
    if isinstance(info.get("stoppstore_trusted"), dict):
        st["trusted_stoppstore"] = info["stoppstore_trusted"]

    resp_b = request_api(cfg, "/api/a51/latest-backup", "GET", timeout=25)
    bk = decrypt_json(aes_key, resp_b["enc"])
    fname = os.path.basename(str(bk.get("filename") or ""))
    if fname and bk.get("data_b64"):
        raw = base64.b64decode(bk["data_b64"])
        digest = hashlib.sha256(raw).hexdigest()
        if bk.get("sha256") and digest != bk["sha256"]:
            raise ValueError("SHA-256 do backup recebido não confere!")
        dest = os.path.join(bdir, fname)
        tmp = dest + ".tmp"
        with open(tmp, "wb") as f:
            f.write(raw)
        try:
            os.chmod(tmp, 0o600)
        except OSError:
            pass
        os.replace(tmp, dest)
        all_bks = sorted([x for x in os.listdir(bdir) if x.endswith(".sql.gz.enc")], reverse=True)
        for old in all_bks[5:]:
            try:
                os.remove(os.path.join(bdir, old))
            except OSError:
                pass
        st["last_backup"] = {
            "filename": fname,
            "size_mb": round(len(raw) / (1024 * 1024), 2),
            "sha256": digest,
            "synced_at": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
        }
        st["last_backup_sync_ts"] = int(time.time())
        add_event(st, f"Cofre sincronizado: {fname} ({st['last_backup']['size_mb']} MB, AES-256)")
        print(f"[+] Cofre A51 sincronizado: {dest} ({st['last_backup']['size_mb']} MB)")

    save_vault_state(aes_key, config_path, st)
    return st


def verify_github_stoppstore(
    cfg: dict,
    aes_key: bytes,
    config_path: str,
    state: dict | None = None,
    server_online: bool = False,
    lock_on_tamper: bool = False,
) -> tuple[bool, str]:
    st = state if state is not None else load_vault_state(aes_key, config_path)
    trusted = st.get("trusted_stoppstore")

    if server_online:
        try:
            resp_k = request_api(cfg, "/api/a51/knowledge", "GET", timeout=10)
            info = decrypt_json(aes_key, resp_k["enc"])
            if isinstance(info.get("stoppstore_trusted"), dict):
                trusted = info["stoppstore_trusted"]
                st["trusted_stoppstore"] = trusted
        except Exception:
            pass

    if not isinstance(trusted, dict) or not trusted.get("apps_sha256"):
        msg = "Sem referência confiável guardada ainda (corre --sync-vault com servidor online)"
        st["github_status"] = msg
        save_vault_state(aes_key, config_path, st)
        return True, msg

    issues = []
    allowed_prefixes = (
        "https://raw.githubusercontent.com/GustavoSanz/Stopp-Store/",
        "https://bina-server.taila8ef3d.ts.net/",
    )
    try:
        sv_url = "https://raw.githubusercontent.com/GustavoSanz/Stopp-Store/main/store-version.json?t=" + str(int(time.time()))
        raw_sv = urllib.request.urlopen(sv_url, timeout=12).read()
        sv = json.loads(raw_sv.decode("utf-8"))
        sv_sha = hashlib.sha256(raw_sv).hexdigest()
        sv_gen = str(sv.get("generated_at") or "")
        tr_gen = str(trusted.get("generated_at") or "")

        if tr_gen and sv_gen and sv_gen < tr_gen:
            msg = f"A aguardar propagação CDN do GitHub ({sv_gen} < {tr_gen})"
            st["github_status"] = msg
            save_vault_state(aes_key, config_path, st)
            return True, msg

        if trusted.get("store_version_sha256") and sv_sha != trusted["store_version_sha256"]:
            issues.append("store-version.json no GitHub difere do manifesto confiável do bina-server")

        gh_apps = {(a.get("package_name") or a.get("id")): a for a in sv.get("catalog", []) if isinstance(a, dict)}
        for pkg, ref in (trusted.get("apps_sha256") or {}).items():
            cur = gh_apps.get(pkg)
            if not cur:
                issues.append(f"App {pkg} desapareceu do GitHub")
                continue
            dl = str(cur.get("download_url") or "")
            if dl and not dl.startswith(allowed_prefixes):
                issues.append(f"URL suspeita em {pkg}: {dl}")
            cur_patches = cur.get("patches") or []
            cur_sha = str((cur_patches[0].get("sha256") if cur_patches else "") or "").strip()
            ref_sha = str(ref.get("sha256") or "").strip()
            if ref_sha and cur_sha != ref_sha:
                issues.append(f"SHA-256 do pacote {pkg} alterado no GitHub")
    except Exception as e:
        msg = f"Aviso ao consultar GitHub: {e}"
        st["github_status"] = msg
        save_vault_state(aes_key, config_path, st)
        return True, msg

    if issues:
        detail = "; ".join(issues)
        st["github_status"] = f"ALERTA: {detail}"
        st["github_alert"] = detail
        add_event(st, f"TAMPERING GITHUB DETETADO: {detail}")
        save_vault_state(aes_key, config_path, st)
        print(f"[!] ALERTA GITHUB STOPP-STORE: {detail}")
        if lock_on_tamper and server_online:
            try:
                set_stoppstore_lockdown(cfg, aes_key, True, f"ALERTA GITHUB: {detail}")
            except Exception as e:
                add_event(st, f"Falha ao ativar lockdown após alerta GitHub: {e}")
                save_vault_state(aes_key, config_path, st)
        return False, detail

    msg = "Integridade OK (manifesto e SHA-256 conferem)"
    st["github_status"] = msg
    st["github_alert"] = None
    save_vault_state(aes_key, config_path, st)
    return True, msg


def _probe_public_status(cfg: dict) -> dict | None:
    for base in cfg.get("server_urls", []):
        url = base.rstrip("/") + "/api/a51/public-status"
        try:
            with urllib.request.urlopen(url, timeout=4) as r:
                if r.status == 200:
                    return json.loads(r.read().decode("utf-8"))
        except Exception:
            pass
    return None


def start_contingency_server(port: int, cfg: dict, aes_key: bytes, config_path: str, lock: threading.Lock):
    class ContingencyHandler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            with lock:
                st = load_vault_state(aes_key, config_path)
            _, bdir, _ = _vault_paths(config_path)
            bk_count = len([x for x in os.listdir(bdir) if x.endswith(".sql.gz.enc")]) if os.path.isdir(bdir) else 0
            if self.path.startswith("/api/status"):
                body = json.dumps({
                    "sentinel": "Kali A51 NetHunter (Modo Rigoroso)",
                    "server_was_offline": st.get("server_was_offline"),
                    "offline_since": st.get("offline_since"),
                    "last_online_at": st.get("last_online_at"),
                    "backups_in_vault": bk_count,
                    "last_backup": st.get("last_backup"),
                    "github_status": st.get("github_status"),
                    "events": st.get("events", [])[-10:],
                }, ensure_ascii=False).encode("utf-8")
                self.send_response(200)
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.end_headers()
                self.wfile.write(body)
                return

            was_off = bool(st.get("server_was_offline"))
            last_bk = st.get("last_backup") or {}
            ev_html = "".join(f"<li>{html.escape(e)}</li>" for e in reversed(st.get("events", [])[-8:]))
            page = f"""<!doctype html>
<html lang="pt"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="15"><title>Kali A51 // Sentinela de Contingência</title>
<style>
body{{font-family:Georgia,serif;background:radial-gradient(circle at 50% 0%,#260a16,#07060a);color:#f4eef2;margin:0;padding:24px;}}
.card{{max-width:680px;margin:0 auto;background:rgba(20,10,18,0.92);border:1px solid rgba(200,29,78,0.5);padding:24px;box-shadow:0 0 40px rgba(200,29,78,0.25);}}
h1{{font-size:1.35rem;letter-spacing:3px;text-transform:uppercase;margin:0 0 6px;}}
.badge{{display:inline-block;padding:4px 10px;font-family:sans-serif;font-size:0.75rem;font-weight:700;letter-spacing:1.5px;margin-bottom:14px;background:{'rgba(239,68,68,0.25)' if was_off else 'rgba(94,234,212,0.18)'};color:{'#fca5a5' if was_off else '#5eead4'};border:1px solid currentColor;}}
p,li{{font-family:sans-serif;font-size:0.88rem;line-height:1.5;color:#d6ccd3;}}
code{{background:rgba(255,255,255,0.08);padding:2px 6px;}}
</style></head><body><main class="card">
<h1>SENTINELA KALI A51 // MODO RIGOROSO</h1>
<div class="badge">{'SERVIDOR PRINCIPAL OFFLINE · AUTO-LOCKDOWN ARMADO 🔒' if was_off else 'BINA-SERVER ONLINE · VIGÍLIA ATIVA ✅'}</div>
<p><strong>Offline desde:</strong> {html.escape(str(st.get('offline_since') or '--'))} &middot; <strong>Último contacto:</strong> {html.escape(str(st.get('last_online_at') or '--'))}</p>
<p><strong>Cofre no A51 ({bk_count} backup(s)):</strong> <code>{html.escape(str(last_bk.get('filename') or 'Nenhum'))}</code> ({html.escape(str(last_bk.get('size_mb') or 0))} MB)</p>
<p><strong>StoppStore GitHub:</strong> {html.escape(str(st.get('github_status') or '--'))}</p>
<hr style="border-color:rgba(244,238,242,0.12);margin:14px 0;">
<strong style="font-family:sans-serif;font-size:0.8rem;letter-spacing:2px;">CRÓNICAS DA SENTINELA</strong>
<ul>{ev_html}</ul>
</main></body></html>""".encode("utf-8")
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(page)

        def log_message(self, format, *args):
            pass

    class ThreadingHTTP(socketserver.ThreadingMixIn, http.server.HTTPServer):
        daemon_threads = True
        allow_reuse_address = True

    srv = ThreadingHTTP(("0.0.0.0", port), ContingencyHandler)
    t = threading.Thread(target=srv.serve_forever, daemon=True)
    t.start()
    print(f"[*] Painel de Contingência Kali A51 ativo em http://0.0.0.0:{port}/")
    return srv


def run_strict_watch(cfg: dict, aes_key: bytes, config_path: str, interval: int = 15, port: int = 9002):
    state_lock = threading.Lock()
    start_contingency_server(port, cfg, aes_key, config_path, state_lock)
    print(f"[*] Sentinela Rigorosa ativa (ciclo={interval}s). Ctrl+C para parar.")
    last_gh_check = 0.0

    while True:
        pub = _probe_public_status(cfg)
        now_ts = time.time()
        now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")

        with state_lock:
            st = load_vault_state(aes_key, config_path)
            if pub is not None:
                was_off = bool(st.get("server_was_offline"))
                off_since = st.get("offline_since")
                st["last_online_at"] = now_str

                if was_off:
                    print(f"\n[!] BinaOS voltou após queda (desde {off_since}) — a auditar e ativar Lockdown Rigoroso!")
                    add_event(st, f"Servidor regressou após queda (desde {off_since}). A executar Nmap + Auto-Lockdown.")
                    save_vault_state(aes_key, config_path, st)

                    alerts = []
                    try:
                        _, alerts, _ = run_scan_and_report(cfg, aes_key)
                    except Exception as e:
                        alerts = [f"Falha no Nmap de regresso: {e}"]

                    verify_github_stoppstore(cfg, aes_key, config_path, st, server_online=True, lock_on_tamper=False)
                    motivo = (
                        f"Modo Rigoroso (Anomalia no regresso): {'; '.join(alerts)}"
                        if alerts
                        else f"Modo Rigoroso: BinaOS reiniciou após queda ({off_since}) — aguarda --unlock"
                    )
                    try:
                        set_stoppstore_lockdown(cfg, aes_key, True, motivo)
                        add_event(st, f"AUTO-LOCKDOWN ATIVADO: {motivo}")
                    except Exception as e:
                        add_event(st, f"Erro ao aplicar Auto-Lockdown: {e}")

                    st["server_was_offline"] = False
                    st["offline_since"] = None
                    save_vault_state(aes_key, config_path, st)
                else:
                    if not st.get("last_backup") or (now_ts - float(st.get("last_backup_sync_ts") or 0) > 1800):
                        try:
                            sync_vault(cfg, aes_key, config_path, st)
                        except Exception as e:
                            add_event(st, f"Aviso ao sincronizar cofre: {e}")
                            save_vault_state(aes_key, config_path, st)
                    if now_ts - last_gh_check >= 60:
                        last_gh_check = now_ts
                        verify_github_stoppstore(cfg, aes_key, config_path, st, server_online=True, lock_on_tamper=True)
                    else:
                        save_vault_state(aes_key, config_path, st)
            else:
                if not st.get("server_was_offline"):
                    st["server_was_offline"] = True
                    st["offline_since"] = now_str
                    add_event(st, "BinaOS ficou OFFLINE — Kali A51 assumiu vigília de contingência.")
                    print(f"\n[!] BinaOS OFFLINE às {now_str} — vigília de contingência ativa!")
                if now_ts - last_gh_check >= 60:
                    last_gh_check = now_ts
                    verify_github_stoppstore(cfg, aes_key, config_path, st, server_online=False, lock_on_tamper=False)
                save_vault_state(aes_key, config_path, st)

        time.sleep(max(5, interval))


def main():
    parser = argparse.ArgumentParser(description="Kali A51 Guarda-Costas para BinaOS")
    parser.add_argument("--config", default=os.path.join(os.path.dirname(__file__), "a51-guard-config.json"))
    parser.add_argument("--fetch", action="store_true")
    parser.add_argument("--scan", action="store_true")
    parser.add_argument("--guard", action="store_true")
    parser.add_argument("--lockdown", action="store_true")
    parser.add_argument("--unlock", action="store_true")
    parser.add_argument("--pair-phone", action="store_true")
    parser.add_argument("--sync-vault", action="store_true")
    parser.add_argument("--verify-github", action="store_true")
    parser.add_argument("--watch", action="store_true")
    parser.add_argument("--interval", type=int, default=15)
    parser.add_argument("--port", type=int, default=9002)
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

    if args.pair_phone:
        pair_nothing_phone(cfg, aes_key, args.reason)
        return

    if args.lockdown:
        set_stoppstore_lockdown(cfg, aes_key, True, args.reason)
    elif args.unlock:
        set_stoppstore_lockdown(cfg, aes_key, False, args.reason)

    if args.sync_vault:
        sync_vault(cfg, aes_key, args.config)
    if args.verify_github:
        ok_gh, msg_gh = verify_github_stoppstore(
            cfg,
            aes_key,
            args.config,
            server_online=_probe_public_status(cfg) is not None,
            lock_on_tamper=True,
        )
        print(f"[GitHub Stopp-Store]: {'OK' if ok_gh else 'ALERTA'} — {msg_gh}")
    if args.watch:
        run_strict_watch(cfg, aes_key, args.config, interval=args.interval, port=args.port)
        return

    if args.scan or args.guard:
        run_scan_and_report(cfg, aes_key)
    if args.fetch or args.guard or (not args.scan and not args.fetch and not args.lockdown and not args.unlock and not args.sync_vault and not args.verify_github and not args.pair_phone):
        fetch_knowledge(cfg, aes_key)


if __name__ == "__main__":
    main()
