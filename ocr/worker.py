"""Card Vault text reader worker: RapidOCR (PP-OCR models on onnxruntime).

Started by the app (src/lib/free/ocr-worker.ts) as one long-lived child
process. It reads one job at a time and never uses the network.

Protocol, one JSON object per line:
- The worker writes {"ready": true} once its models are loaded.
- The app writes {"id": <int>, "image": "<path to a PNG in the job folder>"}
  (a read job; "op": "read" may be given).
- The worker answers {"id": <int>, "width": w, "height": h, "lines": [...]},
  each line {"text", "score", "box": [[x, y] x 4], "turned"}, where "turned"
  means the line was printed upside down within its box (for sideways cards),
  or {"id": <int>, "error": "<short code>"}.
- Card finder job: {"id", "op": "find", "image"}. Answer {"id", "width",
  "height", "finds": [...], "grid": {"cols", "rows", "cells"}}: each find is
  the smallest turned rectangle around one outline seen in one mask (see
  find_candidates); the grid says how much fine detail each cell has.
- Cut job: {"id", "op": "warp", "image", "corners": [[x, y] x 4] as photo
  fractions in the order top left, top right, bottom right, bottom left of
  the card, "out": "<path of a new PNG in the job folder>"}. The worker
  writes the card there, made straight, and answers {"id", "width", "height"}.

Settings come from the environment: CRD_OCR_JOB_DIR (the only folder images
are read from, required), CRD_OCR_MODELS_DIR (default: RapidOCR's own models
folder), CRD_OCR_THREADS (default 4).

`worker.py --self-test` reads a small drawn picture and fails if the text is
not found. The container build runs it to prove the reader works.

Never prints image data or read text anywhere except the answer line.
"""

import hashlib
import json
import os
import socket
import sys
import unicodedata
from pathlib import Path

# The answer channel is a private copy of stdout. Anything else that prints
# (libraries, warnings) goes to stderr, so it can never break the protocol.
_PROTO = os.fdopen(os.dup(1), "w", encoding="utf-8", buffering=1)
os.dup2(2, 1)
sys.stdout = sys.stderr


class _NoNetwork(socket.socket):
    """The reader never needs the network. Any attempt fails at once."""

    def __init__(self, *args, **kwargs):  # noqa: D401
        raise OSError("network use is switched off in the text reader")


def _deny(*args, **kwargs):
    raise OSError("network use is switched off in the text reader")


# onnxruntime's own (C++) usage telemetry sends to Microsoft and does not go
# through Python's socket module, so it is switched off before it loads.
os.environ["ORT_DISABLE_TELEMETRY"] = "1"
socket.socket = _NoNetwork  # type: ignore[misc]
socket.create_connection = _deny  # type: ignore[assignment]
socket.getaddrinfo = _deny  # type: ignore[assignment]

import cv2  # noqa: E402
import numpy as np  # noqa: E402
import onnxruntime  # noqa: E402
from rapidocr import RapidOCR  # noqa: E402
from rapidocr.utils.process_img import map_boxes_to_original  # noqa: E402

MODEL_LIST = Path(__file__).resolve().parent / "models.txt"
MAX_SIDE = 4000
MAX_LINES = 400
MAX_TEXT = 200
MAX_REQUEST = 4096
MIN_SCORE = 0.5
# Card finder: the size it works at, the most outlines it returns, the
# smallest outline it reports (share of the photo), the grid's cells on the
# long side.
FIND_SIDE = 1200
MAX_FINDS = 300
MIN_FIND_AREA = 0.002
GRID_CELLS = 64
# Cut: longest side written, and never enlarged more than this.
WARP_SIDE = 1600
WARP_MAX_SCALE = 2.0


def _models_dir() -> Path:
    given = os.environ.get("CRD_OCR_MODELS_DIR", "").strip()
    if given:
        return Path(given)
    import rapidocr

    return Path(rapidocr.__file__).resolve().parent / "models"


def _checked_models() -> dict:
    """Paths of the three models, each checked against models.txt."""
    folder = _models_dir()
    found = {}
    for raw in MODEL_LIST.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#"):
            continue
        role, sha, name, _url = line.split()
        path = folder / name
        digest = hashlib.sha256()
        with open(path, "rb") as f:
            for chunk in iter(lambda: f.read(1 << 20), b""):
                digest.update(chunk)
        if digest.hexdigest() != sha:
            raise SystemExit(f"model file does not match its checksum: {name}")
        found[role] = str(path)
    if set(found) != {"det", "cls", "rec"}:
        raise SystemExit("models.txt must list det, cls and rec")
    return found


def make_engine() -> RapidOCR:
    onnxruntime.disable_telemetry_events()
    models = _checked_models()
    threads = int(os.environ.get("CRD_OCR_THREADS", "4"))
    threads = max(1, min(threads, 8))
    engine = RapidOCR(
        params={
            "Global.log_level": "error",
            "Global.text_score": MIN_SCORE,
            "Global.model_root_dir": str(_models_dir()),
            "Det.model_path": models["det"],
            "Cls.model_path": models["cls"],
            "Rec.model_path": models["rec"],
            "EngineConfig.onnxruntime.intra_op_num_threads": threads,
            "EngineConfig.onnxruntime.inter_op_num_threads": 1,
        }
    )
    # Load all three models now, so "ready" means the reader can read.
    engine._load_det_model()
    engine._load_cls_model()
    engine._load_rec_model()
    return engine


def _clean(text: str) -> str:
    text = unicodedata.normalize("NFKC", text)
    text = "".join(ch for ch in text if ch.isprintable())
    return " ".join(text.split())[:MAX_TEXT]


def read(engine: RapidOCR, img: np.ndarray) -> list:
    """The steps of RapidOCR.__call__ (pinned 3.10.0), keeping the direction
    classifier's answer per line, which the plain call drops."""
    ori_h, ori_w = img.shape[:2]
    pre, op_record = engine.preprocess_img(img)
    det, cls, rec, _crops = engine.run_ocr_steps(pre, op_record)
    if det.boxes is None or rec.txts is None or rec.scores is None:
        return []
    boxes = map_boxes_to_original(det.boxes, op_record, ori_h, ori_w)
    angles = [c[0] for c in (cls.cls_res or [])]
    out = []
    for i, (box, txt, score) in enumerate(zip(boxes, rec.txts, rec.scores)):
        text = _clean(str(txt))
        if not text or float(score) < MIN_SCORE:
            continue
        pts = [[round(float(p[0]), 1), round(float(p[1]), 1)] for p in np.asarray(box).reshape(-1, 2)[:4]]
        if len(pts) != 4:
            continue
        out.append({
            "text": text,
            "score": round(min(1.0, max(0.0, float(score))), 4),
            "box": pts,
            "turned": i < len(angles) and str(angles[i]) == "180",
        })
        if len(out) >= MAX_LINES:
            break
    return out


def _job_path(path_text: object, job_dir: Path):
    """A .png path directly inside the job folder, or None."""
    if not isinstance(path_text, str) or len(path_text) > 1024 or "\0" in path_text:
        return None
    path = Path(path_text).resolve()
    if path.parent != job_dir or path.suffix != ".png":
        return None
    return path


def _load(path_text: object, job_dir: Path):
    path = _job_path(path_text, job_dir)
    if path is None or not path.is_file():
        return None
    img = cv2.imread(str(path), cv2.IMREAD_COLOR)
    if img is None or img.ndim != 3:
        return None
    h, w = img.shape[:2]
    if h < 1 or w < 1 or h > MAX_SIDE or w > MAX_SIDE:
        return None
    return img



def _fix_polarity(mask: np.ndarray) -> np.ndarray:
    """Cards are what differs from the desk, and the desk is what the photo's
    edge mostly shows: when the edge is mostly marked, the mask is turned
    round so the desk is unmarked."""
    edge = np.concatenate([mask[0, :], mask[-1, :], mask[:, 0], mask[:, -1]])
    if np.count_nonzero(edge) * 2 > edge.size:
        return cv2.bitwise_not(mask)
    return mask


def _masks(gray: np.ndarray) -> list:
    """(name, mask) pairs, each marking what may be cards."""
    out = []
    blur = cv2.GaussianBlur(gray, (5, 5), 0)
    _t, otsu = cv2.threshold(blur, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    out.append(("otsu", _fix_polarity(otsu)))
    for level in (80, 120, 160, 200):
        _t, m = cv2.threshold(blur, level, 255, cv2.THRESH_BINARY)
        out.append((f"level{level}", _fix_polarity(m)))
    # Closed edges: outlines of things, whatever their brightness. The desk
    # is what a flood from the photo's edge reaches; the rest is kept.
    for lo, hi in ((30, 90), (60, 160)):
        edges = cv2.Canny(blur, lo, hi)
        edges = cv2.morphologyEx(edges, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5)))
        h, w = edges.shape
        padded = cv2.copyMakeBorder(edges, 1, 1, 1, 1, cv2.BORDER_CONSTANT, value=0)
        flood = padded.copy()
        fill_mask = np.zeros((h + 4, w + 4), np.uint8)
        cv2.floodFill(flood, fill_mask, (0, 0), 128)
        inside = (flood[1:-1, 1:-1] != 128).astype(np.uint8) * 255
        out.append((f"edges{lo}", inside))
    cleaned = []
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (3, 3))
    for name, m in out:
        # A thin opening parts cards that lie close; it removes lines and
        # specks, never a card.
        cleaned.append((name, cv2.morphologyEx(m, cv2.MORPH_OPEN, kernel)))
    return cleaned


def _rect_corners(rect, w: int, h: int) -> list:
    pts = cv2.boxPoints(rect)
    return [[round(float(x) / w, 5), round(float(y) / h, 5)] for x, y in pts]


def _quad(contour: np.ndarray, w: int, h: int):
    """The outline's own four corners when it simplifies to four points
    (a card seen at a slant is not a rectangle in the photo), else None."""
    hull = cv2.convexHull(contour)
    peri = cv2.arcLength(hull, True)
    for eps in (0.01, 0.02, 0.03, 0.05):
        approx = cv2.approxPolyDP(hull, eps * peri, True)
        if len(approx) == 4:
            return [[round(float(p[0][0]) / w, 5), round(float(p[0][1]) / h, 5)] for p in approx]
    return None


def _edge_run(contour: np.ndarray, w: int, h: int) -> float:
    """Share of the outline's length lying on the photo's border: about 0
    for a card that only touches it, a whole cut side for a card the
    photo's edge cuts."""
    pts = contour.reshape(-1, 2).astype(np.float64)
    if len(pts) < 2:
        return 0.0
    nxt = np.roll(pts, -1, axis=0)
    seg = np.hypot(*(nxt - pts).T)
    total = float(seg.sum())
    if total <= 0:
        return 0.0
    on = 0.0
    for axis, limit, low in ((0, 1, True), (0, w - 2, False), (1, 1, True), (1, h - 2, False)):
        a = pts[:, axis] <= limit if low else pts[:, axis] >= limit
        b = nxt[:, axis] <= limit if low else nxt[:, axis] >= limit
        on += float(seg[a & b].sum())
    return min(1.0, on / total)


def find_candidates(img: np.ndarray) -> dict:
    """Outlines that may be cards, from several masks, and a detail grid.
    Plain picture processing; the app chooses the cards (find-quads.ts)."""
    ph, pw = img.shape[:2]
    scale = min(1.0, FIND_SIDE / max(ph, pw))
    small = cv2.resize(img, (max(1, round(pw * scale)), max(1, round(ph * scale))), interpolation=cv2.INTER_AREA) if scale < 1 else img
    gray = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
    h, w = gray.shape
    total = float(w * h)
    finds = []
    for name, mask in _masks(gray):
        contours, _hier = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for c in contours:
            area = cv2.contourArea(c)
            if area < MIN_FIND_AREA * total:
                continue
            rect = cv2.minAreaRect(c)
            (rw, rh) = rect[1]
            if rw < 2 or rh < 2:
                continue
            x, y, bw, bh = cv2.boundingRect(c)
            finds.append({
                "mask": name,
                "corners": _rect_corners(rect, w, h),
                "quad": _quad(c, w, h),
                "area": round(rw * rh / total, 5),
                "fill": round(min(1.0, area / (rw * rh)), 4),
                "ratio": round(min(rw, rh) / max(rw, rh), 4),
                "edge": bool(x <= 1 or y <= 1 or x + bw >= w - 1 or y + bh >= h - 1),
                "edgeRun": round(_edge_run(c, w, h), 4),
            })
    finds.sort(key=lambda f: -f["area"])
    # Fine detail per cell: mean strength of the Laplacian (print has much,
    # a plain desk little), 0 to 255.
    lap = np.abs(cv2.Laplacian(gray, cv2.CV_32F, ksize=3))
    cell = max(w, h) / GRID_CELLS
    cols = max(1, round(w / cell))
    rows = max(1, round(h / cell))
    grid = cv2.resize(lap, (cols, rows), interpolation=cv2.INTER_AREA)
    cells = [int(v) for v in np.clip(np.rint(grid), 0, 255).astype(np.uint8).reshape(-1)]
    return {"width": int(pw), "height": int(ph), "finds": finds[:MAX_FINDS], "grid": {"cols": int(cols), "rows": int(rows), "cells": cells}}


def warp(img: np.ndarray, corners: object):
    """The card inside four corners (photo fractions: top left, top right,
    bottom right, bottom left), made straight. None when the corners are bad."""
    if not isinstance(corners, list) or len(corners) != 4:
        return None
    ph, pw = img.shape[:2]
    pts = []
    for p in corners:
        if not isinstance(p, list) or len(p) != 2 or not all(isinstance(v, (int, float)) and not isinstance(v, bool) for v in p):
            return None
        x, y = float(p[0]), float(p[1])
        if not (-0.5 <= x <= 1.5 and -0.5 <= y <= 1.5):
            return None
        pts.append([x * pw, y * ph])
    src = np.array(pts, dtype=np.float32)
    top = np.linalg.norm(src[1] - src[0])
    bottom = np.linalg.norm(src[2] - src[3])
    left = np.linalg.norm(src[3] - src[0])
    right = np.linalg.norm(src[2] - src[1])
    ow, oh = max(top, bottom), max(left, right)
    if ow < 8 or oh < 8:
        return None
    scale = min(WARP_MAX_SCALE, WARP_SIDE / max(ow, oh))
    tw, th = max(1, round(ow * scale)), max(1, round(oh * scale))
    dst = np.array([[0, 0], [tw - 1, 0], [tw - 1, th - 1], [0, th - 1]], dtype=np.float32)
    m = cv2.getPerspectiveTransform(src, dst)
    return cv2.warpPerspective(img, m, (tw, th), flags=cv2.INTER_AREA if scale < 1 else cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)


def _answer(obj: dict) -> None:
    _PROTO.write(json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n")
    _PROTO.flush()


def serve() -> None:
    job_dir_text = os.environ.get("CRD_OCR_JOB_DIR", "").strip()
    if not job_dir_text:
        raise SystemExit("CRD_OCR_JOB_DIR is not set")
    job_dir = Path(job_dir_text).resolve()
    engine = make_engine()
    _answer({"ready": True})
    for raw in sys.stdin.buffer:
        job_id = None
        try:
            if len(raw) > MAX_REQUEST:
                raise ValueError("request too long")
            job = json.loads(raw.decode("utf-8"))
            job_id = job.get("id") if isinstance(job, dict) else None
            if not isinstance(job_id, int) or isinstance(job_id, bool):
                raise ValueError("bad id")
            op = job.get("op", "read")
            if op not in ("read", "find", "warp"):
                _answer({"id": job_id, "error": "bad_op"})
                continue
            img = _load(job.get("image"), job_dir)
            if img is None:
                _answer({"id": job_id, "error": "bad_image"})
                continue
            if op == "find":
                _answer({"id": job_id, **find_candidates(img)})
                continue
            if op == "warp":
                out = _job_path(job.get("out"), job_dir)
                if out is None or out.exists():
                    _answer({"id": job_id, "error": "bad_out"})
                    continue
                card = warp(img, job.get("corners"))
                if card is None or not cv2.imwrite(str(out), card):
                    _answer({"id": job_id, "error": "bad_corners"})
                    continue
                _answer({"id": job_id, "width": int(card.shape[1]), "height": int(card.shape[0])})
                continue
            lines = read(engine, img)
            _answer({"id": job_id, "width": int(img.shape[1]), "height": int(img.shape[0]), "lines": lines})
        except Exception:  # noqa: BLE001
            if isinstance(job_id, int) and not isinstance(job_id, bool):
                _answer({"id": job_id, "error": "read_failed"})
            else:
                _answer({"id": -1, "error": "bad_request"})


def self_test() -> None:
    img = np.full((160, 520, 3), 255, dtype=np.uint8)
    cv2.putText(img, "CARD 24", (20, 110), cv2.FONT_HERSHEY_SIMPLEX, 2.6, (20, 20, 20), 7, cv2.LINE_AA)
    lines = read(make_engine(), img)
    text = " ".join(line["text"] for line in lines).upper()
    if "CARD" not in text or "24" not in text:
        raise SystemExit("text reader self test failed")
    print("text reader self test ok")


if __name__ == "__main__":
    if sys.argv[1:] == ["--self-test"]:
        self_test()
    else:
        serve()
