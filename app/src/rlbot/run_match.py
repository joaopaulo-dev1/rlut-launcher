"""RLUT Launcher — Orquestrador RLBot v5 sincronizado (Etapa 4+).

Suporta:
- Reaproveitamento do Rocket League já aberto em modo offline (-rlbot) sem precisar quitar.
- RLBotServer v5 persistente na porta 23234 (não fecha o jogo ao terminar a partida, deixando o pós-jogo rolar livremente).
- Séries reais MD1 / MD3 / MD5 / MD7 (avança automaticamente para Jogo 2, Jogo 3... até atingir as vitórias necessárias).

Uso:
  python run_match.py match <spec.json>
  python run_match.py verify-bot <bot.toml> <server_path>
"""

import ctypes
import json
import math
import os
import re
import signal
import socket
import subprocess
import sys
import threading
import time
from pathlib import Path

import psutil
import rlbot.flat as flat
from rlbot.config import get_human, load_player_config
from rlbot.interface import MsgHandlingResult
from rlbot.managers import MatchManager
from rlbot.managers.rendering import Renderer

STOP_REQUESTED = False
NEXT_GAME_REQUESTED = False
STDIN_TACTIC_OVERRIDE = None
PERSISTENT_SERVER_PORT = 23234

TACTIC_ORDER = [
    "goleiro_max",
    "ultradefensivo",
    "defensivo",
    "equilibrado",
    "ataque",
    "agressivo",
    "ataque_total",
]
TACTIC_HUD_META = {
    "goleiro_max":    ("GOLEIRO MAX.", (56, 189, 248)),
    "ultradefensivo": ("ULTRA DEF.",   (96, 165, 250)),
    "defensivo":      ("DEFENSIVO",    (147, 197, 253)),
    "equilibrado":    ("EQUILIBR.",    (255, 255, 255)),
    "ataque":         ("ATAQUE",       (251, 191, 36)),
    "agressivo":      ("AGRESSIVO",    (251, 146, 60)),
    "ataque_total":   ("ATK TOTAL",    (248, 113, 113)),
}
TACTIC_HUD_GROUP = "rlut_tactic_hud"
TACTIC_HUD_HOLD_SEC = 2.6
VK_B = 0x42
VK_N = 0x4E


class LiveTacticController:
    """Detecta teclas B (Defesa) e N (Ataque) SOMENTE quando o Rocket League esta em primeiro plano
    durante a partida, desenha o overlay diretamente dentro do DirectX do Rocket League (funciona em
    Tela Cheia Exclusiva!) e aplica a postura tatica ao vivo SOMENTE nos bots do seu time (team 0)."""

    def __init__(self, initial_tactic: str = "equilibrado"):
        tid = str(initial_tactic or "equilibrado").lower()
        self.index = TACTIC_ORDER.index(tid) if tid in TACTIC_ORDER else 3
        self.prev_b = False
        self.prev_n = False
        self.last_press_ts = 0.0
        self.last_fg_check = 0.0
        self.rl_foreground = False
        self.last_apply_ts = 0.0
        self._user32 = ctypes.windll.user32 if os.name == "nt" else None
        self.renderer = None
        self.hud_visible = False
        self.hud_hide_at = 0.0
        self.last_direction = ""

    def attach_renderer(self, relay):
        try:
            self.renderer = Renderer(relay)
            self.renderer.set_resolution(1920.0, 1080.0)
        except Exception:
            self.renderer = None

    def show_in_game_hud(self, now: float, direction: str = ""):
        """Desenha o card 'POSTURA DOS BOTS' diretamente no viewport 2D do Rocket League (Tela Cheia Exclusiva)."""
        if self.renderer is None:
            return
        self.last_direction = direction
        self.hud_visible = True
        self.hud_hide_at = now + TACTIC_HUD_HOLD_SEC

        tid = self.tactic_id
        label, rgb = TACTIC_HUD_META.get(tid, ("EQUILIBR.", (255, 255, 255)))
        r, g, b = rgb

        # Coordenadas virtuais 1920x1080 (escaladas automaticamente para qualquer resolucao em Tela Cheia)
        x, y, w, h = 46.0, 878.0, 326.0, 146.0
        cx = x + (w / 2.0)

        border_col = flat.Color(255, 255, 255, 76)
        bg_col = flat.Color(12, 17, 27, 232)
        accent_col = flat.Color(r, g, b, 255)
        glow_col = flat.Color(r, g, b, 92)
        kicker_col = flat.Color(190, 204, 224, 220)
        seg_off_col = flat.Color(255, 255, 255, 46)
        def_col = accent_col if direction == "def" else flat.Color(196, 208, 226, 195)
        atk_col = accent_col if direction == "atk" else flat.Color(196, 208, 226, 195)

        try:
            self.renderer.begin_rendering(TACTIC_HUD_GROUP)
            # Moldura + fundo escuro translúcido + faixa superior colorida
            self.renderer.draw_rect_2d(x - 2.0, y - 2.0, w + 4.0, h + 4.0, border_col)
            self.renderer.draw_rect_2d(x, y, w, h, bg_col)
            self.renderer.draw_rect_2d(x, y, w, 4.0, accent_col)

            # Titulo superior
            self.renderer.draw_string_2d(
                "POSTURA DOS BOTS - SEU TIME",
                cx,
                y + 18.0,
                0.88,
                foreground=kicker_col,
                h_align=flat.TextHAlign.Center,
                v_align=flat.TextVAlign.Top,
            )

            # Nome da postura ativa (com setas laterais estilo FC 26)
            self.renderer.draw_string_2d(
                f"<  {label}  >",
                cx,
                y + 44.0,
                1.62,
                foreground=accent_col,
                h_align=flat.TextHAlign.Center,
                v_align=flat.TextVAlign.Top,
            )

            # Barra de 7 niveis
            bar_pad = 24.0
            gap = 8.0
            seg_w = (w - (bar_pad * 2.0) - (gap * 6.0)) / 7.0
            bar_y = y + 92.0
            for i in range(7):
                sx = x + bar_pad + i * (seg_w + gap)
                if i == self.index:
                    self.renderer.draw_rect_2d(sx - 2.0, bar_y - 4.0, seg_w + 4.0, 15.0, glow_col)
                    self.renderer.draw_rect_2d(sx, bar_y - 2.0, seg_w, 11.0, accent_col)
                else:
                    self.renderer.draw_rect_2d(sx, bar_y, seg_w, 7.0, seg_off_col)

            # Legenda de teclas B / N
            self.renderer.draw_string_2d(
                "[B] DEFESA",
                x + bar_pad,
                y + 117.0,
                0.86,
                foreground=def_col,
                h_align=flat.TextHAlign.Left,
                v_align=flat.TextVAlign.Top,
            )
            self.renderer.draw_string_2d(
                "ATAQUE [N]",
                x + w - bar_pad,
                y + 117.0,
                0.86,
                foreground=atk_col,
                h_align=flat.TextHAlign.Right,
                v_align=flat.TextVAlign.Top,
            )

            self.renderer.end_rendering()
        except Exception:
            pass

    def hide_in_game_hud(self):
        if not self.hud_visible:
            return
        self.hud_visible = False
        self.hud_hide_at = 0.0
        if self.renderer is not None:
            try:
                self.renderer.clear_render_group(TACTIC_HUD_GROUP)
            except Exception:
                pass

    def tick_hud(self, now: float):
        if self.hud_visible and now >= self.hud_hide_at:
            self.hide_in_game_hud()

    @property
    def tactic_id(self) -> str:
        return TACTIC_ORDER[self.index]

    def _is_rl_foreground(self, now: float) -> bool:
        if self._user32 is None:
            return False
        if now - self.last_fg_check < 0.22:
            return self.rl_foreground
        self.last_fg_check = now
        try:
            hwnd = self._user32.GetForegroundWindow()
            if not hwnd:
                self.rl_foreground = False
                return False
            pid = ctypes.c_ulong(0)
            self._user32.GetWindowThreadProcessId(hwnd, ctypes.byref(pid))
            if not pid.value:
                self.rl_foreground = False
                return False
            proc = psutil.Process(pid.value)
            self.rl_foreground = (proc.name() or "").lower() == "rocketleague.exe"
        except Exception:
            self.rl_foreground = False
        return self.rl_foreground

    def poll_hotkeys(self, now: float):
        """Retorna evento de mudanca de tatica se B ou N foi pressionado no Rocket League."""
        global STDIN_TACTIC_OVERRIDE
        self.tick_hud(now)

        if STDIN_TACTIC_OVERRIDE is not None:
            wanted = STDIN_TACTIC_OVERRIDE
            STDIN_TACTIC_OVERRIDE = None
            if wanted in TACTIC_ORDER:
                old = self.index
                self.index = TACTIC_ORDER.index(wanted)
                direction = "def" if self.index < old else "atk"
                self.show_in_game_hud(now, direction)
                emit("tactic_changed", tacticId=self.tactic_id, tacticIndex=self.index, direction=direction, atEdge=(self.index == old))
                return

        if not self._is_rl_foreground(now):
            self.prev_b = False
            self.prev_n = False
            return

        b_down = bool(self._user32.GetAsyncKeyState(VK_B) & 0x8000)
        n_down = bool(self._user32.GetAsyncKeyState(VK_N) & 0x8000)

        b_edge = b_down and not self.prev_b
        n_edge = n_down and not self.prev_n
        self.prev_b = b_down
        self.prev_n = n_down

        if (b_edge or n_edge) and (now - self.last_press_ts) >= 0.14:
            self.last_press_ts = now
            old_idx = self.index
            if b_edge:
                self.index = max(0, self.index - 1)
                self.show_in_game_hud(now, "def")
                emit("tactic_changed", tacticId=self.tactic_id, tacticIndex=self.index, direction="def", atEdge=(self.index == old_idx))
            elif n_edge:
                self.index = min(len(TACTIC_ORDER) - 1, self.index + 1)
                self.show_in_game_hud(now, "atk")
                emit("tactic_changed", tacticId=self.tactic_id, tacticIndex=self.index, direction="atk", atEdge=(self.index == old_idx))

    def apply_live_blue_tactic(self, mm: MatchManager, pkt, now: float):
        """Aplica postura tatica suave e natural ao vivo SOMENTE nos bots do time Azul (team == 0 e is_bot == True).
        Nunca toca no jogador humano nem nos adversarios (team == 1), nunca teleporta carros e so roda em MatchPhase.Active."""
        tid = self.tactic_id
        if tid == "equilibrado":
            return
        if now - self.last_apply_ts < 0.12:
            return
        if pkt is None or pkt.match_info is None:
            return
        if pkt.match_info.match_phase != flat.MatchPhase.Active:
            return
        players = getattr(pkt, "players", None) or []
        balls = getattr(pkt, "balls", None) or []
        if not players or not balls:
            return
        self.last_apply_ts = now

        ball = balls[0]
        ball_loc = ball.physics.location
        ball_vel = ball.physics.velocity
        bx, by = float(ball_loc.x), float(ball_loc.y)
        bvy = float(ball_vel.y)

        # Seleciona EXCLUSIVAMENTE os bots do seu time (team == 0 e is_bot == True)
        blue_bots = []
        for idx, car in enumerate(players):
            if int(getattr(car, "team", -1)) == 0 and bool(getattr(car, "is_bot", False)):
                if float(getattr(car, "demolished_timeout", 0.0) or 0.0) <= 0.0:
                    blue_bots.append((idx, car))
        if not blue_bots:
            return

        # Ordena do bot mais recuado (menor Y, mais perto do gol azul y=-5120) para o mais avancado
        blue_bots.sort(key=lambda item: float(item[1].physics.location.y))
        desired_cars = {}

        for role_idx, (car_idx, car) in enumerate(blue_bots):
            loc = car.physics.location
            vel = car.physics.velocity
            cx, cy, cz = float(loc.x), float(loc.y), float(loc.z)
            vx, vy, vz = float(vel.x), float(vel.y), float(vel.z)
            boost = float(getattr(car, "boost", 0.0) or 0.0)
            dist_ball = math.hypot(cx - bx, cy - by)
            is_ground = cz < 120.0

            dvx = 0.0
            dvy = 0.0
            new_boost = None

            if tid == "goleiro_max":
                # Bot mais recuado atua como goleiro fixo (defesa maxima), segundo bot protege meio-campo defensivo
                if role_idx == 0:
                    if cy < -1200.0 and boost < 60.0:
                        new_boost = min(100.0, boost + 12.0)
                    if is_ground and cy > -2400.0 and dist_ball > 650.0:
                        dvy = -125.0
                        if abs(cx) > 950.0:
                            dvx = -55.0 if cx > 0 else 55.0
                else:
                    if cy < 0.0 and boost < 48.0:
                        new_boost = min(100.0, boost + 8.0)
                    if is_ground and cy > 500.0 and dist_ball > 700.0:
                        dvy = -95.0

            elif tid == "ultradefensivo":
                if cy < -600.0 and boost < 52.0:
                    new_boost = min(100.0, boost + 9.0)
                if is_ground and cy > 1100.0 and dist_ball > 700.0:
                    dvy = -90.0

            elif tid == "defensivo":
                if cy < -1500.0 and boost < 42.0:
                    new_boost = min(100.0, boost + 7.0)
                if is_ground and cy > 2200.0 and bvy < -250.0 and dist_ball > 750.0:
                    dvy = -65.0

            elif tid == "ataque":
                if cy > 0.0 and boost < 48.0:
                    new_boost = min(100.0, boost + 8.0)
                if is_ground and by > 700.0 and cy < -1400.0 and dist_ball > 900.0:
                    dvy = 75.0

            elif tid == "agressivo":
                if cy > -400.0 and boost < 68.0:
                    new_boost = min(100.0, boost + 11.0)
                if is_ground and by > -300.0 and cy < -500.0 and dist_ball > 800.0:
                    dvy = 105.0

            elif tid == "ataque_total":
                if cy > -1200.0 and boost < 86.0:
                    new_boost = min(100.0, boost + 15.0)
                if is_ground and by > -1100.0 and cy < 450.0 and dist_ball > 700.0:
                    dvy = 135.0
                    if abs(cx - bx) > 850.0:
                        dvx = 45.0 if bx > cx else -45.0

            if dvx != 0.0 or dvy != 0.0 or new_boost is not None:
                phys = None
                if dvx != 0.0 or dvy != 0.0:
                    nvx = max(-2250.0, min(2250.0, vx + dvx))
                    nvy = max(-2250.0, min(2250.0, vy + dvy))
                    phys = flat.DesiredPhysics(velocity=flat.Vector3Partial(x=nvx, y=nvy, z=vz))
                desired_cars[car_idx] = flat.DesiredCarState(
                    physics=phys,
                    boost_amount=new_boost,
                )

        if desired_cars:
            try:
                mm.set_game_state(cars=desired_cars)
            except Exception:
                pass


def emit(event: str, **data):
    payload = {"event": event, "ts": int(time.time() * 1000), **data}
    print(json.dumps(payload, ensure_ascii=False), flush=True)


def handle_sigterm(_signum, _frame):
    global STOP_REQUESTED
    STOP_REQUESTED = True


signal.signal(signal.SIGTERM, handle_sigterm)
signal.signal(signal.SIGINT, handle_sigterm)


def start_stdin_stop_watcher():
    """No Windows, SIGTERM encerra abruptamente sem executar finally.
    Este watcher le 'STOP' (encerrar bots), 'NEXT_GAME' (avancar serie) ou 'TACTIC:<id>' no stdin."""
    def _watch():
        global STOP_REQUESTED, NEXT_GAME_REQUESTED, STDIN_TACTIC_OVERRIDE
        try:
            for line in sys.stdin:
                raw = line.strip()
                cmd = raw.upper()
                if cmd == "STOP":
                    STOP_REQUESTED = True
                    return
                if cmd == "NEXT_GAME":
                    NEXT_GAME_REQUESTED = True
                elif cmd.startswith("TACTIC:"):
                    STDIN_TACTIC_OVERRIDE = raw.split(":", 1)[1].strip().lower()
        except Exception:
            pass
        STOP_REQUESTED = True

    threading.Thread(target=_watch, daemon=True).start()


def port_open(port: int, timeout: float = 0.25) -> bool:
    if not 0 < port < 65536:
        return False
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.settimeout(timeout)
        return s.connect_ex(("127.0.0.1", port)) == 0


def find_free_port(start: int = 23260, end: int = 23295) -> int:
    for p in range(start, end):
        if not port_open(p, 0.1):
            return p
    return start


def enum_by_name(enum_cls, name: str, default):
    if not name:
        return default
    want = str(name).lower()
    for attr in dir(enum_cls):
        if attr.startswith("_"):
            continue
        if attr.lower() == want:
            return getattr(enum_cls, attr)
    return default


def kill_process_tree(pid: int):
    try:
        parent = psutil.Process(pid)
        children = parent.children(recursive=True)
    except psutil.Error:
        return
    for ch in children:
        try:
            ch.terminate()
        except psutil.Error:
            pass
    try:
        parent.terminate()
    except psutil.Error:
        pass
    try:
        _, alive = psutil.wait_procs([*children, parent], timeout=3)
    except psutil.Error:
        return
    for proc in alive:
        try:
            proc.kill()
        except psutil.Error:
            pass


def is_rl_running() -> bool:
    for pr in psutil.process_iter(["name"]):
        try:
            nm = (pr.info.get("name") or "").lower()
            if nm == "rocketleague.exe":
                return True
        except psutil.Error:
            pass
    return False


def is_rl_running_with_rlbot_arg() -> bool:
    for pr in psutil.process_iter(["name", "cmdline"]):
        try:
            nm = (pr.info.get("name") or "").lower()
            if nm == "rocketleague.exe":
                cmd = " ".join(pr.info.get("cmdline") or []).lower()
                if "-rlbot" in cmd:
                    return True
        except psutil.Error:
            pass
    return False


def find_rlbot_server_pid():
    for pr in psutil.process_iter(["pid", "name"]):
        try:
            if (pr.info.get("name") or "").lower() == "rlbotserver.exe":
                return pr.info["pid"]
        except psutil.Error:
            pass
    return None


def start_ephemeral_server(server_path: Path, port: int):
    """Usado apenas por verify-bot em porta temporaria."""
    emit("server_starting", port=port, serverPath=str(server_path))
    env = os.environ.copy()
    env.pop("ELECTRON_RUN_AS_NODE", None)
    env.pop("__COMPAT_LAYER", None)
    proc = subprocess.Popen(
        [str(server_path), str(port)],
        cwd=str(server_path.parent),
        stdin=subprocess.DEVNULL,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
        bufsize=1,
        encoding="utf-8",
        errors="replace",
        shell=False,
        env=env,
    )
    server_lines = []

    def reader():
        if not proc.stdout:
            return
        for raw in proc.stdout:
            line = re.sub(r"\x1b\[[0-9;]*m", "", raw).strip()
            if line:
                server_lines.append(line)
                if len(server_lines) > 120:
                    server_lines.pop(0)

    threading.Thread(target=reader, daemon=True).start()
    deadline = time.monotonic() + 15.0
    while time.monotonic() < deadline:
        if proc.poll() is not None:
            raise RuntimeError(f"RLBotServer encerrou (code={proc.returncode}): {' | '.join(server_lines[-4:])}")
        if port_open(port, 0.2):
            emit("server_ready", port=port, pid=proc.pid)
            return proc, server_lines
        time.sleep(0.2)
    kill_process_tree(proc.pid)
    raise RuntimeError(f"Timeout aguardando RLBotServer na porta {port}.")


def ensure_persistent_server(server_path: Path, log_path: Path, port: int = PERSISTENT_SERVER_PORT):
    """Garante que o RLBotServer.exe esteja escutando na porta 23234.
    - Se o Rocket League JA estiver aberto (-rlbot) e a porta 23234 ativa, reaproveita sem derrubar o jogo.
    - Se o Rocket League NAO estiver aberto, SEMPRE reinicia um RLBotServer ocioso antigo para evitar servidor travado."""
    server_lines = []
    reused = False
    server_pid = find_rlbot_server_pid()
    rl_alive = is_rl_running()

    if port_open(port, 0.25) and rl_alive:
        reused = True
        emit("server_ready", port=port, pid=server_pid or 0, reused=True)
    else:
        # Se houver RLBotServer ocioso sem Rocket League aberto (ex: tentativa anterior cancelada), encerra e inicia limpo!
        if server_pid:
            kill_process_tree(server_pid)
            time.sleep(0.5)
        emit("server_starting", port=port, serverPath=str(server_path))
        log_path.parent.mkdir(parents=True, exist_ok=True)
        log_fh = open(log_path, "w", encoding="utf-8", errors="replace")
        env = os.environ.copy()
        env.pop("ELECTRON_RUN_AS_NODE", None)
        env["__COMPAT_LAYER"] = "RunAsInvoker"
        env["RLBOT_LOG_LEVEL"] = "debug"
        flags = 0
        if os.name == "nt":
            # NUNCA combinar DETACHED_PROCESS + CREATE_NO_WINDOW (inválido no Win32 e bloqueia abertura via Epic)
            flags = subprocess.CREATE_NEW_PROCESS_GROUP | subprocess.CREATE_NO_WINDOW
        proc = subprocess.Popen(
            [str(server_path), str(port)],
            cwd=str(server_path.parent),
            stdin=subprocess.DEVNULL,
            stdout=log_fh,
            stderr=subprocess.STDOUT,
            shell=False,
            env=env,
            creationflags=flags,
        )
        log_fh.close()
        server_pid = proc.pid

        deadline = time.monotonic() + 15.0
        while time.monotonic() < deadline:
            if proc.poll() is not None:
                tail = ""
                try:
                    tail = " | ".join(log_path.read_text(encoding="utf-8", errors="replace").splitlines()[-4:])
                except Exception:
                    pass
                raise RuntimeError(f"RLBotServer encerrou antes de abrir porta {port} (code={proc.returncode}). {tail}")
            if port_open(port, 0.2):
                emit("server_ready", port=port, pid=server_pid, reused=False)
                break
            time.sleep(0.2)
        else:
            kill_process_tree(server_pid)
            raise RuntimeError(f"Tempo limite excedido aguardando RLBotServer abrir a porta {port}.")

    # Tail do arquivo de log do servidor persistente a partir do final atual
    stop_tail = threading.Event()
    start_offset = log_path.stat().st_size if (reused and log_path.is_file()) else 0

    def tail_reader():
        offset = start_offset
        while not stop_tail.is_set():
            try:
                if log_path.is_file():
                    sz = log_path.stat().st_size
                    if sz < offset:
                        offset = 0
                    if sz > offset:
                        with open(log_path, "r", encoding="utf-8", errors="replace") as fh:
                            fh.seek(offset)
                            chunk = fh.read()
                            offset = fh.tell()
                        for raw in chunk.splitlines():
                            line = re.sub(r"\x1b\[[0-9;]*m", "", raw).strip()
                            if not line:
                                continue
                            server_lines.append(line)
                            if len(server_lines) > 200:
                                server_lines.pop(0)
                            if "Launching Rocket League" in line:
                                emit("launching_rl", line=line)
                            elif "Launched bot:" in line:
                                emit("bot_launched", line=line)
                            elif "Agents ready:" in line:
                                emit("agents_ready_progress", line=line)
                            elif "Spawning deferred" in line or "Spawning " in line:
                                emit("agents_waiting", line=line)
                            elif "Loading map" in line or "Got map info" in line:
                                emit("map_loading", line=line)
                            elif "Connected to Rocket League" in line or "BridgeHandler" in line and "connected" in line.lower():
                                emit("rl_bridge_connected", line=line)
                            elif "ERROR" in line or "Exception" in line or "WARN" in line:
                                emit("server_log_warn", line=line)
            except Exception:
                pass
            time.sleep(0.15)

    threading.Thread(target=tail_reader, daemon=True).start()
    return server_pid, reused, server_lines, stop_tail


def verify_single_bot(bot_toml_path: Path, server_path: Path):
    emit("verify_start", botToml=str(bot_toml_path))
    if not bot_toml_path.is_file():
        emit("verify_result", ok=False, error=f"bot.toml nao encontrado: {bot_toml_path}")
        return 1

    try:
        cfg = load_player_config(bot_toml_path, team=0)
    except Exception as exc:
        emit("verify_result", ok=False, error=f"Falha no parser RLBot v5: {exc}")
        return 1

    variety = cfg.variety
    agent_id = getattr(variety, "agent_id", "")
    bot_name = getattr(variety, "name", bot_toml_path.parent.name)
    root_dir = Path(getattr(variety, "root_dir", "") or bot_toml_path.parent)
    run_cmd = str(getattr(variety, "run_command", "")).replace("\\\\", "\\")
    exe_path = (root_dir / run_cmd).resolve()

    if not exe_path.is_file():
        emit("verify_result", ok=False, error=f"Executavel nao encontrado: {exe_path}")
        return 1

    port = find_free_port(23260, 23295)
    server_proc = None
    bot_proc = None
    try:
        server_proc, _ = start_ephemeral_server(server_path, port)
        env = os.environ.copy()
        env["RLBOT_SERVER_PORT"] = str(port)
        env["RLBOT_AGENT_ID"] = str(agent_id)
        env["__COMPAT_LAYER"] = "RunAsInvoker"

        t0 = time.monotonic()
        bot_proc = subprocess.Popen(
            [str(exe_path)],
            cwd=str(root_dir),
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            shell=False,
            env=env,
        )

        output_tail = []

        def drain():
            if not bot_proc.stdout:
                return
            for ln in bot_proc.stdout:
                s = ln.strip()
                if s:
                    output_tail.append(s)
                    if len(output_tail) > 15:
                        output_tail.pop(0)

        threading.Thread(target=drain, daemon=True).start()

        stayed_alive = True
        exit_code = None
        fatal_error_line = None
        fatal_markers = (
            "ModuleNotFoundError:",
            "ImportError:",
            "Failed to execute script",
            "Traceback (most recent call last)",
            "Unhandled exception",
            "FATAL:",
            "Assertion failed",
        )
        while time.monotonic() - t0 < 5.5:
            rc = bot_proc.poll()
            for line in list(output_tail):
                if any(m in line for m in fatal_markers):
                    fatal_error_line = line
                    break
            if rc is not None:
                stayed_alive = False
                exit_code = rc
                break
            if fatal_error_line and (time.monotonic() - t0) > 1.0:
                time.sleep(0.4)
                rc2 = bot_proc.poll()
                if rc2 is not None:
                    stayed_alive = False
                    exit_code = rc2
                break
            time.sleep(0.15)

        elapsed_ms = int((time.monotonic() - t0) * 1000)
        if fatal_error_line:
            emit("verify_result", ok=False, botName=bot_name, agentId=agent_id, exePath=str(exe_path),
                 exitCode=exit_code, elapsedMs=elapsed_ms,
                 error=f"Erro de runtime/dependência detectado no bot: {fatal_error_line}", logs=output_tail[-6:])
            return 1

        if stayed_alive:
            emit("verify_result", ok=True, botName=bot_name, agentId=agent_id, exePath=str(exe_path),
                 pid=bot_proc.pid, elapsedMs=elapsed_ms, logs=output_tail[-5:])
            return 0

        if exit_code == 0:
            emit("verify_result", ok=True, botName=bot_name, agentId=agent_id, exePath=str(exe_path),
                 exitCode=0, elapsedMs=elapsed_ms, note="Executavel iniciou e encerrou limpo (exit 0) sem partida ativa.",
                 logs=output_tail[-5:])
            return 0

        emit("verify_result", ok=False, botName=bot_name, agentId=agent_id, exePath=str(exe_path),
             exitCode=exit_code, elapsedMs=elapsed_ms,
             error=f"Processo do bot encerrou com erro (exitCode={exit_code}).", logs=output_tail[-5:])
        return 1
    except Exception as exc:
        emit("verify_result", ok=False, error=str(exc))
        return 1
    finally:
        if bot_proc and bot_proc.poll() is None:
            kill_process_tree(bot_proc.pid)
        if server_proc and server_proc.poll() is None:
            kill_process_tree(server_proc.pid)


def wins_needed_for_series(series_id: str) -> int:
    s = str(series_id or "Unlimited").lower()
    if s == "threegames":
        return 2
    if s == "fivegames":
        return 3
    if s == "sevengames":
        return 4
    return 1


def apply_livery(config, livery: dict):
    """Aplica o preset real do jogador pro (carro, decal, rodas, boost, trail, explosao,
    acabamento, cores e pinturas) por cima do loadout padrao do bot.toml, zerando
    chapeu (hat_id=0) e antena (antenna_id=0) para nunca vazar itens de platina/diamante."""
    if not livery or not isinstance(livery, dict):
        return
    variety = getattr(config, "variety", None)
    if variety is None:
        return
    loadout = getattr(variety, "loadout", None)
    if loadout is None:
        loadout = flat.PlayerLoadout()
        variety.loadout = loadout

    def to_color(val):
        if not val or not isinstance(val, (list, tuple)) or len(val) < 3:
            return None
        r, g, b = (max(0, min(255, int(x))) for x in val[:3])
        return flat.Color(r, g, b, 255)

    primary = to_color(livery.get("primary"))
    secondary = to_color(livery.get("secondary"))
    if primary is not None:
        loadout.primary_color_lookup = primary
    if secondary is not None:
        loadout.secondary_color_lookup = secondary

    # Sobrescreve TODOS os slots para que nada do loadout.toml original do bot vaze
    if livery.get("carId") is not None:
        loadout.car_id = int(livery["carId"])
    if livery.get("decalId") is not None:
        loadout.decal_id = int(livery["decalId"])
    if livery.get("wheelsId") is not None:
        loadout.wheels_id = int(livery["wheelsId"])
    if livery.get("boostId") is not None:
        loadout.boost_id = int(livery["boostId"])
    if livery.get("trailsId") is not None:
        loadout.trails_id = int(livery["trailsId"])
    if livery.get("goalExplosionId") is not None:
        loadout.goal_explosion_id = int(livery["goalExplosionId"])
    if livery.get("paintFinishId") is not None:
        loadout.paint_finish_id = int(livery["paintFinishId"])
    if livery.get("customFinishId") is not None:
        loadout.custom_finish_id = int(livery["customFinishId"])

    # Remove toppers/antenas de qualquer bot (0 = nenhum)
    loadout.hat_id = int(livery.get("hatId", 0) or 0)
    loadout.antenna_id = int(livery.get("antennaId", 0) or 0)

    # Cria um LoadoutPaint limpo para que pinturas do bot.toml original nunca vazem
    paint = flat.LoadoutPaint(
        car_paint_id=int(livery.get("bodyPaintId", 0) or 0),
        decal_paint_id=int(livery.get("decalPaintId", 0) or 0),
        wheels_paint_id=int(livery.get("wheelsPaintId", 0) or 0),
        boost_paint_id=int(livery.get("boostPaintId", 0) or 0),
        antenna_paint_id=0,
        hat_paint_id=0,
        trails_paint_id=int(livery.get("trailsPaintId", 0) or 0),
        goal_explosion_paint_id=int(livery.get("goalExplosionPaintId", 0) or 0),
    )
    loadout.loadout_paint = paint


def run_match(spec_path: Path):
    start_stdin_stop_watcher()
    spec = json.loads(spec_path.read_text(encoding="utf-8"))
    server_path = Path(spec["serverPath"])
    if not server_path.is_file():
        emit("error", code="RLBOT_SERVER_MISSING", message=f"RLBotServer.exe nao encontrado: {server_path}")
        return 1

    tactic_ctrl = LiveTacticController(spec.get("blueTactic", "equilibrado"))
    tactic_engine_map = spec.get("tacticEngineMap") or {}

    def build_players(active_tactic_id: str):
        built = []
        blue_bot_slot = 0
        override_tomls = tactic_engine_map.get(active_tactic_id) or []
        for car in spec.get("cars", []):
            team = int(car.get("team", 0))
            kind = str(car.get("type", "rlbot")).lower()
            if kind == "human":
                built.append(get_human(team))
            else:
                toml_str = car["botToml"]
                if team == 0 and override_tomls:
                    cand = override_tomls[blue_bot_slot % len(override_tomls)]
                    if cand and Path(cand).is_file():
                        toml_str = cand
                    blue_bot_slot += 1
                bot_toml = Path(toml_str)
                if not bot_toml.is_file():
                    emit("error", code="BOT_NOT_FOUND", message=f"bot.toml ausente para {car.get('name')}: {bot_toml}")
                    return None
                try:
                    cfg = load_player_config(bot_toml, team)
                    custom_name = str(car.get("playerName") or "").strip()
                    if custom_name and hasattr(cfg, "variety") and hasattr(cfg.variety, "name"):
                        cfg.variety.name = custom_name[:24]
                    if car.get("livery"):
                        apply_livery(cfg, car["livery"])
                    built.append(cfg)
                except Exception as exc:
                    emit("error", code="BOT_CONFIG_ERROR", message=f"Falha ao carregar bot {car.get('name')}: {exc}")
                    return None
        return built

    players = build_players(tactic_ctrl.tactic_id)
    if players is None:
        return 1
    if not players:
        emit("error", code="NO_PARTICIPANTS", message="Nenhum participante configurado para a partida.")
        return 1

    series_id = spec.get("seriesLength", "Unlimited")
    wins_needed = wins_needed_for_series(series_id)
    best_of = (wins_needed * 2) - 1
    is_freeplay = bool(spec.get("freeplay", False))
    if is_freeplay:
        wins_needed = 1
        best_of = 1

    mutators = flat.MutatorSettings(
        match_length=enum_by_name(flat.MatchLengthMutator, spec.get("matchLength", "FiveMinutes"), flat.MatchLengthMutator.FiveMinutes),
        series_length=flat.SeriesLengthMutator.Unlimited,  # Orquestramos MD3/MD5/MD7 jogo a jogo com controle real
        boost_amount=enum_by_name(flat.BoostAmountMutator, spec.get("boost", "NormalBoost"), flat.BoostAmountMutator.NormalBoost),
    )

    reuse_open = bool(spec.get("reuseOpenGame", False)) or is_rl_running_with_rlbot_arg()
    launcher_enum = flat.Launcher.NoLaunch if reuse_open else enum_by_name(flat.Launcher, spec.get("launcher", "Epic"), flat.Launcher.Epic)

    def make_config(use_no_launch: bool, active_players=None):
        return flat.MatchConfiguration(
            launcher=flat.Launcher.NoLaunch if use_no_launch else launcher_enum,
            auto_start_agents=True,
            wait_for_agents=not is_freeplay,
            game_map_upk=spec.get("map", "Stadium_P"),
            player_configurations=active_players if active_players is not None else players,
            game_mode=enum_by_name(flat.GameMode, spec.get("gameMode", "Soccar"), flat.GameMode.Soccar),
            skip_replays=bool(spec.get("skipReplays", False)),
            instant_start=bool(spec.get("instantStart", False)),
            freeplay=is_freeplay,
            mutators=mutators,
            existing_match_behavior=flat.ExistingMatchBehavior.Restart,
            enable_state_setting=True,
            performance_monitor=flat.PerformanceMonitor.NeverShow,
            enable_rendering=flat.DebugRendering.OnByDefault,
        )

    log_path = spec_path.parent / "rlbot_server.log"
    mm = None
    stop_tail = None
    ready_timeout_s = float(spec.get("readyTimeoutSeconds", 120))

    try:
        server_pid, reused_server, server_lines, stop_tail = ensure_persistent_server(
            server_path, log_path, PERSISTENT_SERVER_PORT
        )

        mm = MatchManager(server_path)
        mm.rlbot_server_port = PERSISTENT_SERVER_PORT
        mm.connect(wants_match_communications=False, wants_ball_predictions=False, close_between_matches=False)
        relay = mm.rlbot_interface
        tactic_ctrl.attach_renderer(relay)

        series_blue_wins = 0
        series_orange_wins = 0
        total_blue_goals = 0
        total_orange_goals = 0
        game_num = 1
        last_score = (0, 0)
        rl_seen_alive = is_rl_running()
        has_human = any(str(c.get("type", "")).lower() == "human" for c in spec.get("cars", []))
        # No primeiro boot a frio do Rocket League (-rlbot), o mapa abre rapido demais antes do perfil local/PRI
        # registrar no placar (jogador entra sem aparecer nas pontuacoes). Fazemos 1 sincronizacao limpa atras da
        # cortina preta de carregamento para garantir que o jogador apareca 100% no placar desde o Jogo 1!
        cold_start_sync_pending = (not reuse_open) and (not is_freeplay) and has_human

        while not STOP_REQUESTED:
            use_no_launch = reuse_open or (game_num > 1) or is_rl_running_with_rlbot_arg()
            emit(
                "match_starting",
                map=spec.get("map", "Stadium_P"),
                playerCount=len(players),
                launcher="NoLaunch" if use_no_launch else spec.get("launcher", "Epic"),
                reusedGame=use_no_launch,
                gameNum=game_num,
                seriesBlueWins=series_blue_wins,
                seriesOrangeWins=series_orange_wins,
                winsNeeded=wins_needed,
                bestOf=best_of,
            )

            # Drena pacotes antigos antes de iniciar o novo jogo da serie
            for _ in range(32):
                r_pre = relay.handle_incoming_messages(blocking=False)
                if r_pre != MsgHandlingResult.MORE_MSGS_QUEUED:
                    break
            mm.packet = None

            # Atualiza os motores do time Azul se a tatica mudou via B/N durante o jogo anterior da serie
            active_players = players if game_num == 1 else (build_players(tactic_ctrl.tactic_id) or players)
            mm.start_match(make_config(use_no_launch, active_players), wait_for_start=False, ensure_server_started=False)

            start_wait = time.monotonic()
            match_entered = False
            saw_non_ended_after_start = False
            last_score = (0, 0)
            last_phase = "Inactive"
            last_rl_check = time.monotonic()
            game_finished = False
            restarting_for_profile_sync = False

            while not STOP_REQUESTED:
                if not match_entered and (time.monotonic() - start_wait) > ready_timeout_s:
                    emit("error", code="AGENTS_TIMEOUT", message=f"Os bots nao ficaram prontos em {int(ready_timeout_s)}s.")
                    return 1

                now_mono = time.monotonic()
                if now_mono - last_rl_check >= 2.0:
                    last_rl_check = now_mono
                    alive = is_rl_running()
                    if alive:
                        rl_seen_alive = True
                    elif rl_seen_alive and (match_entered or game_num > 1):
                        emit("match_ended", blueScore=last_score[0], orangeScore=last_score[1],
                             seriesBlueWins=series_blue_wins, seriesOrangeWins=series_orange_wins,
                             winsNeeded=wins_needed, bestOf=best_of, reason="rocket_league_closed")
                        return 0
                    if not port_open(PERSISTENT_SERVER_PORT, 0.15):
                        if match_entered or game_num > 1:
                            emit("match_ended", blueScore=last_score[0], orangeScore=last_score[1],
                                 seriesBlueWins=series_blue_wins, seriesOrangeWins=series_orange_wins,
                                 winsNeeded=wins_needed, bestOf=best_of, reason="server_exited")
                            return 0
                        emit("error", code="SERVER_CRASHED", message="RLBotServer encerrou inesperadamente.", logs=server_lines[-6:])
                        return 1

                terminated = False
                for _ in range(64):
                    res = relay.handle_incoming_messages(blocking=False)
                    if res == MsgHandlingResult.TERMINATED:
                        terminated = True
                        break
                    if res == MsgHandlingResult.NO_INCOMING_MSGS:
                        break
                if terminated:
                    if match_entered or game_num > 1:
                        emit("match_ended", blueScore=last_score[0], orangeScore=last_score[1],
                             seriesBlueWins=series_blue_wins, seriesOrangeWins=series_orange_wins,
                             winsNeeded=wins_needed, bestOf=best_of, reason="server_disconnected")
                        return 0
                    emit("error", code="RLBOT_DISCONNECTED", message="RLBotServer encerrou a conexao antes da partida iniciar.", logs=server_lines[-6:])
                    return 1

                pkt = mm.packet
                if pkt is not None and pkt.match_info is not None:
                    phase_val = pkt.match_info.match_phase
                    phase_name = str(phase_val).split(".")[-1]
                    teams = getattr(pkt, "teams", None) or []
                    blue = int(teams[0].score) if len(teams) > 0 else last_score[0]
                    orange = int(teams[1].score) if len(teams) > 1 else last_score[1]

                    if phase_val not in (flat.MatchPhase.Inactive, flat.MatchPhase.Ended):
                        saw_non_ended_after_start = True

                    if not match_entered and saw_non_ended_after_start and phase_val not in (flat.MatchPhase.Inactive, flat.MatchPhase.Ended):
                        # Se foi boot a frio do Rocket League, aguarda o perfil local/placar estabilizar e ressincroniza 1x atras da tela preta
                        if cold_start_sync_pending and game_num == 1:
                            cold_start_sync_pending = False
                            emit("agents_waiting", line="Sincronizando perfil do jogador e placar da partida…")
                            sync_until = time.monotonic() + 5.5
                            while time.monotonic() < sync_until and not STOP_REQUESTED:
                                for _ in range(16):
                                    if relay.handle_incoming_messages(blocking=False) != MsgHandlingResult.MORE_MSGS_QUEUED:
                                        break
                                time.sleep(0.1)
                            if not STOP_REQUESTED:
                                restarting_for_profile_sync = True
                                break

                        match_entered = True
                        last_score = (blue, orange)
                        emit("match_active", phase=phase_name, blueScore=blue, orangeScore=orange,
                             gameNum=game_num, seriesBlueWins=series_blue_wins, seriesOrangeWins=series_orange_wins,
                             winsNeeded=wins_needed, bestOf=best_of)

                    if match_entered and (blue, orange) != last_score:
                        last_score = (blue, orange)
                        emit("score_update", phase=phase_name, blueScore=blue, orangeScore=orange,
                             gameNum=game_num, seriesBlueWins=series_blue_wins, seriesOrangeWins=series_orange_wins,
                             winsNeeded=wins_needed, bestOf=best_of)

                    if match_entered and phase_val == flat.MatchPhase.Ended and last_phase != "Ended":
                        total_blue_goals += blue
                        total_orange_goals += orange
                        if blue > orange:
                            series_blue_wins += 1
                        elif orange > blue:
                            series_orange_wins += 1

                        emit(
                            "series_game_ended",
                            gameNum=game_num,
                            blueScore=blue,
                            orangeScore=orange,
                            seriesBlueWins=series_blue_wins,
                            seriesOrangeWins=series_orange_wins,
                            winsNeeded=wins_needed,
                            bestOf=best_of,
                        )
                        game_finished = True
                        break

                    last_phase = phase_name

                if match_entered:
                    tactic_ctrl.poll_hotkeys(now_mono)
                    if pkt is not None:
                        tactic_ctrl.apply_live_blue_tactic(mm, pkt, now_mono)

                time.sleep(0.03)

            if restarting_for_profile_sync:
                reuse_open = True
                continue

            if STOP_REQUESTED:
                # Usuario clicou em "Parar Bots": encerra bots/partida ativa mas mantem o Rocket League aberto
                try:
                    mm.stop_match()
                except Exception:
                    pass
                emit("match_ended", blueScore=last_score[0], orangeScore=last_score[1],
                     seriesBlueWins=series_blue_wins, seriesOrangeWins=series_orange_wins,
                     winsNeeded=wins_needed, bestOf=best_of, reason="stopped_by_user")
                return 0

            if game_finished:
                # Verifica se a serie terminou (MD1=1, MD3=2, MD5=3, MD7=4 vitórias)
                if series_blue_wins >= wins_needed or series_orange_wins >= wins_needed:
                    emit(
                        "match_ended",
                        blueScore=total_blue_goals if best_of > 1 else last_score[0],
                        orangeScore=total_orange_goals if best_of > 1 else last_score[1],
                        lastGameBlue=last_score[0],
                        lastGameOrange=last_score[1],
                        seriesBlueWins=series_blue_wins,
                        seriesOrangeWins=series_orange_wins,
                        winsNeeded=wins_needed,
                        bestOf=best_of,
                        gamesPlayed=game_num,
                        reason="completed",
                    )
                    # NAO fecha o Rocket League nem derruba RLBotServer: deixa a comemoracao e o pos-jogo rolarem!
                    return 0

                # Serie continua! Aguarda o jogador confirmar a proxima partida (Pronto / Ready) no pos-jogo do Rocket League
                # SEM fechar o jogo e SEM precisar quitar para o menu principal!
                global NEXT_GAME_REQUESTED
                NEXT_GAME_REQUESTED = False
                next_game = game_num + 1
                target_map_lower = str(spec.get("map", "Stadium_P")).lower()
                map_info_baseline = sum(1 for ln in list(server_lines) if "Got map info" in ln)
                ended_at = time.monotonic()
                last_confirm_check = ended_at

                emit(
                    "series_waiting_confirm",
                    nextGame=next_game,
                    seriesBlueWins=series_blue_wins,
                    seriesOrangeWins=series_orange_wins,
                    winsNeeded=wins_needed,
                    bestOf=best_of,
                )

                confirm_reason = None
                while not STOP_REQUESTED:
                    for _ in range(32):
                        res_w = relay.handle_incoming_messages(blocking=False)
                        if res_w == MsgHandlingResult.TERMINATED:
                            emit("match_ended", blueScore=total_blue_goals, orangeScore=total_orange_goals,
                                 seriesBlueWins=series_blue_wins, seriesOrangeWins=series_orange_wins,
                                 winsNeeded=wins_needed, bestOf=best_of, reason="server_disconnected")
                            return 0
                        if res_w != MsgHandlingResult.MORE_MSGS_QUEUED:
                            break

                    now_w = time.monotonic()
                    tactic_ctrl.poll_hotkeys(now_w)
                    if now_w - last_confirm_check >= 2.0:
                        last_confirm_check = now_w
                        if not is_rl_running():
                            emit("match_ended", blueScore=total_blue_goals, orangeScore=total_orange_goals,
                                 seriesBlueWins=series_blue_wins, seriesOrangeWins=series_orange_wins,
                                 winsNeeded=wins_needed, bestOf=best_of, reason="rocket_league_closed")
                            return 0
                        if not port_open(PERSISTENT_SERVER_PORT, 0.15):
                            emit("match_ended", blueScore=total_blue_goals, orangeScore=total_orange_goals,
                                 seriesBlueWins=series_blue_wins, seriesOrangeWins=series_orange_wins,
                                 winsNeeded=wins_needed, bestOf=best_of, reason="server_exited")
                            return 0

                    if NEXT_GAME_REQUESTED:
                        NEXT_GAME_REQUESTED = False
                        confirm_reason = "launcher_next_game"
                        break

                    # Aguarda 1.0s apos o apito final para ignorar qualquer pacote residual do Jogo anterior
                    if (now_w - ended_at) >= 1.0:
                        # 1) Jogador clicou em "Pronto / Confirmar" no pos-jogo e o Rocket League recarregou a arena
                        cur_map_lines = [ln for ln in list(server_lines) if "Got map info" in ln]
                        if len(cur_map_lines) > map_info_baseline:
                            new_lines = cur_map_lines[map_info_baseline:]
                            arena_reloaded = any(
                                (target_map_lower in ln.lower()) or ("menu" not in ln.lower() and "mainmenu" not in ln.lower())
                                for ln in new_lines
                            )
                            if arena_reloaded:
                                confirm_reason = "rl_rematch_map_reload"
                                break

                        # 2) Jogador clicou em "Pronto / Confirmar" e o Rocket League iniciou revanche direto na mesma arena
                        pkt_w = mm.packet
                        if pkt_w is not None and pkt_w.match_info is not None:
                            ph_w = pkt_w.match_info.match_phase
                            if ph_w in (
                                flat.MatchPhase.Countdown,
                                flat.MatchPhase.Kickoff,
                                flat.MatchPhase.Active,
                                flat.MatchPhase.GoalScored,
                            ):
                                confirm_reason = f"rl_rematch_phase_{str(ph_w).split('.')[-1]}"
                                break

                    time.sleep(0.03)

                if STOP_REQUESTED:
                    try:
                        mm.stop_match()
                    except Exception:
                        pass
                    emit("match_ended", blueScore=total_blue_goals, orangeScore=total_orange_goals,
                         seriesBlueWins=series_blue_wins, seriesOrangeWins=series_orange_wins,
                         winsNeeded=wins_needed, bestOf=best_of, reason="stopped_by_user")
                    return 0

                emit(
                    "series_next_game",
                    nextGame=next_game,
                    seriesBlueWins=series_blue_wins,
                    seriesOrangeWins=series_orange_wins,
                    winsNeeded=wins_needed,
                    bestOf=best_of,
                    confirmReason=confirm_reason or "confirmed",
                )
                game_num = next_game

        return 0
    except Exception as exc:
        emit("error", code="ORCHESTRATOR_ERROR", message=str(exc))
        return 1
    finally:
        try:
            tactic_ctrl.hide_in_game_hud()
        except Exception:
            pass
        if stop_tail is not None:
            stop_tail.set()
        if mm is not None:
            try:
                # Desconecta apenas este cliente Python sem derrubar o RLBotServer persistente nem o Rocket League!
                mm.disconnect()
            except Exception:
                pass


def main():
    if len(sys.argv) < 3:
        emit("error", code="INVALID_ARGS", message="Uso: run_match.py <match|verify-bot> <path> [server_path]")
        sys.exit(2)
    cmd = sys.argv[1]
    if cmd == "verify-bot":
        if len(sys.argv) < 4:
            emit("error", code="INVALID_ARGS", message="Uso: run_match.py verify-bot <bot.toml> <RLBotServer.exe>")
            sys.exit(2)
        sys.exit(verify_single_bot(Path(sys.argv[2]), Path(sys.argv[3])))
    elif cmd == "match":
        sys.exit(run_match(Path(sys.argv[2])))
    else:
        emit("error", code="INVALID_CMD", message=f"Comando desconhecido: {cmd}")
        sys.exit(2)


if __name__ == "__main__":
    main()
