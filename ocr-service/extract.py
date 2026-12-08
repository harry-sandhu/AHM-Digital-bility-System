"""Reads a photographed Tally-style tax invoice by *position*.

Input: OCR text boxes with coordinates (see ocr_engine.ocr_boxes).
Output: values for the bilty form, plus warnings for anything uncertain.

Approach: straighten the page, then locate fixed anchors ("Invoice No.",
"Consignee (Ship to)", "Motor Vehicle No." ...) and read the area beside or
below each one. GSTINs are repaired by position and checked with their
built-in check character.
"""
import math
import difflib
import re
import statistics
from datetime import datetime
from difflib import SequenceMatcher

from gstin import check_char, is_valid
from words_amount import total_from_items

GSTIN_RE = re.compile(r"[0-9A-Z]{15}")
VEHICLE_RE = re.compile(r"\b([A-Z]{2})\s?(\d{1,2})\s?([A-Z]{1,3})\s?(\d{4})\b")
DATE_RE = re.compile(r"(\d{1,2})\s?-\s?([A-Za-z]{3})\s?-\s?(\d{2,4})")
LR_RE = re.compile(r"(\d{3,7})\s*dt\.?\s*(\d{1,2}\s?-\s?[A-Za-z]{3}\s?-\s?\d{2,4})", re.I)
AMOUNT_RE = re.compile(r"\d[\d,]*\.\d{2}")
# OCR sometimes inserts spaces or turns commas into dots: "13,78 765.00", "13.78.765.00"
_LOOSE_AMOUNT = re.compile(
    r"(?<![\d,.])(?:\d{1,3}(?:[,.]\d{2,3}|[ ]\d{3}(?=[.,]\d{2}(?!\d)))*|\d+)[.,]\d{2}(?![\d]|[.,]\d)"
)
_STRICT_AMOUNT = re.compile(r"^(\d{1,3}(,\d{3})*|\d{1,2}(,\d{2})*,\d{3}|\d+)\.\d{2}$")


_ANY_NUMBER = re.compile(r"(?<![\d,.])\d[\d,.]*\d")


def parse_amounts(text):
    """-> [(value, well_formed)] for every money amount in `text`."""
    out = []
    for m in _LOOSE_AMOUNT.finditer(text):
        raw = m.group(0).strip()
        digits = re.sub(r"\D", "", raw)
        if len(digits) < 3:
            continue
        out.append((int(digits[:-2]) + int(digits[-2:]) / 100.0, bool(_STRICT_AMOUNT.match(raw))))
    if not out:
        # Damaged grouping the strict pattern rejects: "3,54000.00" (a comma was not read) or
        # "3,00,00000" (the decimal point was not read). Money always ends in two decimals, and
        # no real group after a separator has 5 digits, so both can still be read.
        for m in _ANY_NUMBER.finditer(text):
            raw = m.group(0)
            digits = re.sub(r"\D", "", raw)
            last = re.split(r"[,.]", raw)[-1]
            if len(digits) >= 3 and (re.search(r"[,.]\d{2}$", raw) or len(last) == 5):
                out.append((int(digits[:-2]) + int(digits[-2:]) / 100.0, False))
    return out
PCS_RE = re.compile(r"(\d[\d,]*(?:\.\d+)?)\s*P[CGO]S", re.I)
_PIECE_UNITS = {"PCS", "PGS", "PCO", "NOS", "NO", "BAG", "BAGS", "BOX", "BOXES", "CTN", "BDL", "ROLL", "ROLLS"}
_WEIGHT_UNITS = {"KG": "KG", "KGS": "KG", "MT": "MT", "MTS": "MT", "QTL": "QTL"}
QTY_RE = re.compile(r"(\d[\d,]*(?:\.\d+)?)\s*(P[CGO]S|NOS?|KGS?|MTS?|QTL|BAGS?|BOXES|BOX|SQMT|SQM|LTRS?|CTN|BDL|ROLLS?)(?![A-Za-z])", re.I)
UNIT_WORD = re.compile(r"\b(?:P[CGO]S|NOS?|KGS?|MTS?|QTL|BAGS?|BOXES|BOX|SQ?MT|SQM|LTRS?|CTN|BDL|ROLLS?)\b", re.I)
PACKS_RE = re.compile(r"(\d+)\s*(BAGS?|BOXES|BOX|CARTONS?|DRUMS?|ROLLS?|BUNDLES?|PKTS?)\s*[X\u00d7]\s*(\d+(?:\.\d+)?)\s*(KGS?)?", re.I)


def _num(text):
    # "7,00000": OCR lost the decimal point of "7,000.00" (nothing groups 5 digits after a comma)
    if "," in text and "." not in text and len(text.rsplit(",", 1)[1]) == 5:
        text = text[:-2] + "." + text[-2:]
    v = float(text.replace(",", ""))
    return str(int(v)) if v == int(v) else f"{v:g}"

# characters OCR commonly swaps, by the kind of character the position needs
_TO_DIGIT = {"O": "0", "Q": "0", "D": "0", "I": "1", "L": "1", "S": "5", "B": "8", "Z": "2", "G": "6", "T": "7"}
_TO_LETTER = {"0": "O", "1": "I", "5": "S", "8": "B", "2": "Z", "6": "G", "7": "T"}
# per-position type of a GSTIN: D=digit, L=letter, A=either, Z=literal Z
_GSTIN_SHAPE = "DDLLLLLDDDDLAZA"


class Item:
    __slots__ = ("text", "conf", "x0", "y0", "x1", "y1")

    def __init__(self, text, conf, pts):
        self.text, self.conf = text.strip(), conf
        xs, ys = [p[0] for p in pts], [p[1] for p in pts]
        self.x0, self.x1, self.y0, self.y1 = min(xs), max(xs), min(ys), max(ys)

    @property
    def h(self):
        return self.y1 - self.y0

    @property
    def cy(self):
        return (self.y0 + self.y1) / 2


def _deskew(boxes):
    """Rotate all coordinates so the text lines are horizontal."""
    angles = []
    for b in boxes:
        (x0, y0), (x1, y1) = b["pts"][0], b["pts"][1]
        if len(b["text"]) > 4 and (x1 - x0) > 30:
            angles.append(math.degrees(math.atan2(y1 - y0, x1 - x0)))
    tilt = statistics.median(angles) if angles else 0.0
    if abs(tilt) < 0.25:
        return [Item(b["text"], b["conf"], b["pts"]) for b in boxes], 0.0
    allp = [p for b in boxes for p in b["pts"]]
    cx = sum(p[0] for p in allp) / len(allp)
    cy = sum(p[1] for p in allp) / len(allp)
    c, s = math.cos(math.radians(-tilt)), math.sin(math.radians(-tilt))
    rot = lambda p: [cx + (p[0] - cx) * c - (p[1] - cy) * s, cy + (p[0] - cx) * s + (p[1] - cy) * c]
    return [Item(b["text"], b["conf"], [rot(p) for p in b["pts"]]) for b in boxes], tilt


def clean_company(name):
    """Drop Tally's financial-year suffix: "... Ltd. (2026-27)" -> "... Ltd."."""
    return re.sub(r"\s*\(?\s*20\d\d-\d\d\s*\)?\s*$", "", name or "").strip()


def tidy(line):
    line = line.replace("：", ":").replace("’", "'")
    line = re.sub(r"\s+", " ", line).strip(" :;-|")
    line = re.sub(r",(?=[A-Za-z0-9])", ", ", line)          # "Kichha Road,Rudrapur"
    line = re.sub(r"(?<=[a-z])\.(?=[A-Z][a-z])", ". ", line)  # "Pvt.Ltd." -> "Pvt. Ltd."
    line = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", line)           # "RudrapurU.S." -> "Rudrapur U.S."
    line = re.sub(r"(?<=[A-Z]\.)(?=[A-Z][a-z])", " ", line)     # "U.S.Nagar" -> "U.S. Nagar"
    return line


def _norm(s):
    return re.sub(r"[^a-z0-9]", "", s.lower())


_LABELISH = re.compile(r"\b(no|date|dated|order|note|ref|reference|bill|way|dispatch|delivery|terms|mode)\b", re.I)


def clean_invoice_no(text):
    """An invoice number has a digit and is one token ("S/26-27/153", "636").
    Anything else is a neighbouring label or junk and is better left blank."""
    for tok in re.split(r"\s+", tidy(text or "")):
        if re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9/\-._]{0,24}", tok) and re.search(r"\d", tok) and not _LABELISH.search(tok):
            return tok
    return None


def to_iso(text):
    m = DATE_RE.search(text or "")
    if not m:
        return None
    d, mon, y = m.groups()
    try:
        return datetime.strptime(f"{int(d)}-{mon.title()}-{y[-2:]}", "%d-%b-%y").strftime("%Y-%m-%d")
    except ValueError:
        return None


# ---------------------------------------------------------------- GSTIN ----

# characters OCR confuses with each other (either direction)
_CONFUSABLE = {"O": "0", "0": "O", "I": "1", "1": "I", "S": "5", "5": "S", "B": "8", "8": "B",
               "Z": "2", "2": "Z", "G": "6", "6": "G", "T": "7", "7": "T", "Q": "0", "D": "0"}


def fix_gstin(raw):
    """Repair look-alike characters; return (gstin, status).

    status is "valid"      - the check character matches (after only fixing
                             characters of the wrong *kind* for their position),
                "repaired"  - exactly one look-alike swap made it valid; plausible
                             but it can be a coincidence (about 1 in 36 per try), so
                             callers must ask the user to verify,
                "unverified"- the check character doesn't match; returned as read.
    The check character is never rewritten to force a pass.
    """
    s = re.sub(r"[^0-9A-Z]", "", (raw or "").upper())
    if len(s) != 15:
        return None, "unverified"
    out = []
    for ch, kind in zip(s, _GSTIN_SHAPE):
        if kind == "D" and not ch.isdigit():
            ch = _TO_DIGIT.get(ch, ch)
        elif kind == "L" and not ch.isalpha():
            ch = _TO_LETTER.get(ch, ch)
        elif kind == "Z" and ch != "Z":
            ch = "Z" if ch in "2S5" else ch
        out.append(ch)
    cand = "".join(out)
    if is_valid(cand):
        return cand, "valid"

    fixes = set()
    for i, ch in enumerate(cand):
        alt = _CONFUSABLE.get(ch)
        if alt:
            trial = cand[:i] + alt + cand[i + 1:]
            if is_valid(trial):
                fixes.add(trial)
    if len(fixes) == 1:
        return fixes.pop(), "repaired"
    return cand, "unverified"


_GSTIN_SHAPE_RE = re.compile(r"^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$")
_RANK = {"valid": 0, "repaired": 1, "unverified": 2}


def find_gstin(text):
    """Best GSTIN-looking token in `text` -> (gstin, status), or (None, "unverified").
    Tokens that are not even shaped like a GSTIN after repair are ignored
    (addresses are full of 15-character runs)."""
    squashed = re.sub(r"[\s:]", "", text.upper())
    best = None
    for m in re.finditer(r"(?=([0-9A-Z]{15}))", squashed):
        g, status = fix_gstin(m.group(1))
        if g and _GSTIN_SHAPE_RE.match(g):
            if status == "valid":
                return g, status
            if best is None or _RANK[status] < _RANK[best[1]]:
                best = (g, status)
    return best or (None, "unverified")


def _gstin_warning(field, status):
    if status == "repaired":
        return f"{field}: a look-alike character was corrected, please verify"
    if status == "unverified":
        return f"{field}: check character does not match, please verify"
    return None


# --------------------------------------------------------------- layout ----

class Page:
    def __init__(self, boxes):
        self.items, self.tilt = _deskew(boxes)

    def find(self, pattern, below=None):
        rx = re.compile(pattern, re.I)
        hits = [i for i in self.items if rx.search(_norm_text(i.text))]
        if below is not None:
            hits = [i for i in hits if i.y0 > below]
        return sorted(hits, key=lambda i: (i.y0, i.x0))

    def anchor(self, target, threshold=0.78):
        """Best fuzzy match for a printed label, tolerating OCR typos
        ("Consignec (Ship to)", "Buyer (Bil to")."""
        t = _letters(target)
        best, best_r = None, threshold
        for i in self.items:
            txt = _letters(i.text)
            if len(txt) < max(3, len(t) - 4):
                continue
            r = SequenceMatcher(None, txt[: len(t) + 2], t).ratio()
            if r >= best_r:
                best, best_r = i, r
        return best

    def anchor_any(self, targets, threshold=0.78):
        """Like anchor() but accepts several wordings of the same label. Short
        wordings ("shipto", "lrno") must match exactly so that e.g. "Buyer's Order
        No." is never mistaken for "Buyer"."""
        best, best_r = None, 0.0
        for target in targets:
            t = _letters(target)
            for i in self.items:
                txt = _letters(i.text)
                if len(t) <= 7:
                    r = 1.0 if txt == t else 0.0
                    if r and len(txt) != len(t):
                        r = 0.0
                else:
                    if len(txt) < len(t) - 4:
                        continue
                    r = SequenceMatcher(None, txt[: len(t) + 2], t).ratio()
                    if r < threshold:
                        r = 0.0
                if r > best_r:
                    best, best_r = i, r
        return best

    def region(self, x0=-1e9, x1=1e9, y0=-1e9, y1=1e9):
        return sorted(
            (i for i in self.items if i.x0 >= x0 and i.x1 <= x1 and i.cy >= y0 and i.cy <= y1),
            key=lambda i: (round(i.cy / (max(i.h, 1) * 0.6)), i.x0),
        )

    def below(self, label, max_rows=2.6, min_rows=0.35, x_pad=(-12, 140)):
        """Items just under `label` in the same column."""
        h = max(label.h, 12)
        return sorted(
            (i for i in self.items
             if i is not label
             and label.y1 + (min_rows - 1) * h <= i.y0 + 0.0 <= label.y1 + max_rows * h
             and i.y0 > label.y0 + 0.3 * h
             and label.x0 + x_pad[0] <= i.x0 <= label.x0 + x_pad[1]),
            key=lambda i: (i.y0, i.x0),
        )


def _letters(t):
    return re.sub(r"[^a-z0-9]", "", t.lower())


def _norm_text(t):
    return re.sub(r"[^A-Za-z0-9/.&()]", "", t)


# --------------------------------------------------------------- extract ---

_STOP_ADDR = re.compile(r"^(mob|gstin|gst\s*no|st\w{2,4}\s*name|msme|cin\s*[UL]\d|e-?\s?mail|pan\b|party\s*pan|udyam|code\s*:|place\s*of\s*supply)", re.I)
_LABELS = re.compile(r"motor|vehicle|terms|bill\s*of|delivery|dispatch|destination|mode|reference|other|buyer", re.I)


def _block_lines(items):
    """Group a block's items into text lines (same row -> joined left to right)."""
    lines, cur, cur_y = [], [], None
    for i in sorted(items, key=lambda i: (i.cy, i.x0)):
        if cur and abs(i.cy - cur_y) <= max(6, i.h * 0.3):
            cur.append(i)
        else:
            if cur:
                lines.append(cur)
            cur, cur_y = [i], i.cy
    if cur:
        lines.append(cur)
    return [" ".join(i.text for i in sorted(l, key=lambda i: i.x0)) for l in lines]


def _party(lines):
    """name, address lines, mobile, gstin(valid?) from a Consignee/seller block."""
    name = tidy(lines[0]) if lines else None
    addr, mobile = [], None
    gstin = (None, "unverified")
    for ln in lines[1:]:
        m = re.search(r"Mob\w*\W{0,3}(\d[\d\s]{8,12}\d)", ln, re.I)
        if m:
            mobile = re.sub(r"\D", "", m.group(1))[:10]
            continue
        g = find_gstin(ln)
        if g[0] and gstin[0] is None:
            gstin = g
            continue
        if _STOP_ADDR.match(tidy(ln)):
            continue
        if not addr or True:
            addr.append(tidy(ln))
    return name, addr, mobile, gstin


_STATES = {
    "andhra pradesh", "arunachal pradesh", "assam", "bihar", "chhattisgarh", "goa", "gujarat", "haryana",
    "himachal pradesh", "jharkhand", "karnataka", "kerala", "madhya pradesh", "maharashtra", "manipur",
    "meghalaya", "mizoram", "nagaland", "odisha", "orissa", "punjab", "rajasthan", "rajathan", "sikkim",
    "tamil nadu", "telangana", "tripura", "uttar pradesh", "uttarakhand", "uttaranchal", "west bengal",
    "jammu and kashmir", "jammu & kashmir", "ladakh", "chandigarh", "puducherry", "india",
    "uttarpradesh", "uttrakhand", "up", "uk", "mp", "hp", "hr", "pb", "rj", "gj", "mh", "dl", "j&k",
}
_STATE_ANYWHERE = re.compile(r"(?i)(?:" + "|".join(sorted((re.escape(x) for x in _STATES if len(x) > 5), key=len, reverse=True)) + r")")
_STATE_TAIL = re.compile(r"(?i)\s+(?:" + "|".join(sorted((re.escape(x) for x in _STATES if len(x) > 3), key=len, reverse=True)) + r")$")


def _is_state(p):
    p = p.lower().strip(" .")
    return p in _STATES or bool(difflib.get_close_matches(p, _STATES, n=1, cutoff=0.82))


def city_of(lines):
    """The town an address ends in ("..., Bhiwadi, Distt. Alwar, Rajasthan-301707" -> "Bhiwadi").

    Takes the last comma-separated part that is not a state, pin code, district
    or country; falls back to the district. None when nothing sensible is left.
    """
    parts = []
    for ln in lines or []:
        ln = re.sub(r"\([^)]*(\)|$)", " ", ln)           # "(U.S. Nagar)", also when the ")" was not read
        parts += re.split(r"[,\n]|(?<![Dd]istt)(?<![Dd]ist)(?<![Vv]ill)(?<=[a-z]{3})\.\s+(?=[A-Z])", ln)   # "Po Danpur. Rudrapur"
    towns, district = [], None
    for p in parts:
        p = re.sub(r"(?i)(?:\b[uj]?\.?\s*s\.|u\.?\s*s\.|\bu\.?\s*s\s+)\s*nag\w*", " ", p)           # "(U.S. Nagar)" whose brackets were not read, also "S.Nagar"
        p = _STATE_ANYWHERE.sub(" ", p)                                  # a state glued on: "Kashipuruttrakhand"
        p = re.sub(r"\b\d{6}\b", " ", p)                  # pin code
        p = re.sub(r"(?i)\bcode\s*:?\s*\d+", " ", p)
        p = re.sub(r"\s*[-:.]+\s*$", "", tidy(p)).strip(" -.:")
        t = re.search(r"(?i)\bteh(?:sil)?\b[.:\s]*(.+)$", p)          # "VILL:NOORPURA TEH:BHAWANIGARH"
        if t:
            p = t.group(1)
        p = re.sub(r"(?i)^(?:vpo|vill?(?:age)?|po)\b[.:\s]*", "", p)  # "VPO.HAMBRAN", "Vill: X"
        p = _STATE_TAIL.sub("", p).strip(" -.:")                       # "JHAJJAR HARYANA"
        if not p or _is_state(p) or not re.search(r"[A-Za-z]{3}", p):
            continue
        m = re.match(r"(?i)dist(?:t|rict)?\.?\s*[:.]?\s*(.+)", p)
        if m:
            district = m.group(1).strip()
            continue
        towns.append(p)
    city = towns[-1] if towns else district
    if (not city or len(city) > 30 or re.search(r"\d", city)
            or re.search(r"(?i)\b(ltd|pvt|private|limited|industries|traders|enterprises|corporation|company|co\.?)\b", city)):
        return None
    city = re.sub(r"(?i)^p\.?o\.?\s+\w+\s+", "", city)      # "Po Danpur Rudrapur" -> "Rudrapur"
    city = re.sub(r"(?i)^(east|west|north|south|central)\s+(delhi)$", r"\2", city)
    return city.title()


def thicknesses(item_lines):
    """Thicknesses (mm) in item lines, smallest first: "125mm Plywood" (row 1 + 25mm) -> [25].

    OCR often glues the row number onto the size ("225mm", "39mm"). When the size
    sits at the very start of the line (no separate row number before it), a
    leading digit equal to the row number is dropped if what is left is plausible.
    """
    out, row = set(), 0
    for line in item_lines:
        line = line.strip()
        m = re.search(r"(\d+)\s*mm\b", line, re.I)
        if not m:
            continue
        row += 1
        d = m.group(1)
        if m.start() == 0 and len(d) > 1:
            if d.startswith(str(row)) and 3 <= int(d[len(str(row)):] or 0) <= 40:
                d = d[len(str(row)):]
            elif len(d) >= 3:
                d = d[-2:]
        if 3 <= int(d) <= 40:
            out.add(int(d))
    return sorted(out)


def _fuzzy_total_labels(page, below):
    """"Total" read as "Taial" / "Totai": short items whose letters are close to "total" (cheap, only used when
    no label starts with "Total")."""
    out = []
    for i in page.items:
        t = _letters(i.text)
        if i.y0 > below and 4 <= len(t) <= 6 and SequenceMatcher(None, t, "total").ratio() >= 0.6:
            out.append(i)
    return sorted(out, key=lambda i: (i.y0, i.x0))


def repair_series_slash(token, items):
    """OCR often reads the "/" of a numbered series ("SC/1526") as a letter or digit ("SCI1526", "SC11526").
    The same invoice prints its plain number elsewhere (the Delivery Note / Dispatch Doc fields hold "1526"), so
    when `token` is letters + ONE stray character + exactly such a separately printed number, that stray
    character was the slash."""
    if not token or "/" in token:
        return token
    m = re.match(r"^([A-Za-z]{1,5}?)([Il1|!])(\d{2,})$", token)
    if not m:
        return token
    prefix, tail = m.group(1), m.group(3)
    others = sum(1 for i in items if i.text.strip() == tail)
    # the stray char may be a digit read from "/": then `tail` could be one digit longer than the real number
    shorter = m.group(3)[1:] if m.group(2) == "1" else None
    if others:
        return f"{prefix}/{tail}"
    if shorter and len(shorter) >= 2 and sum(1 for i in items if i.text.strip() == shorter):
        return f"{prefix}/{shorter}"
    return token


def _goods_anchor(page, inv_label):
    """A stand-in for the "Description of Goods" heading when that heading was not read: the first row that holds
    an HSN code with a quantity to its right marks where the goods start. -> Item or None."""
    h0 = max(inv_label.h, 12)
    hsns = sorted((i for i in page.items if re.fullmatch(r"\d{4}|\d{6}|\d{8}", i.text.strip()) and i.y0 > inv_label.y1 + 4 * h0),
                  key=lambda i: (i.y0, i.x0))
    for hsn in hsns:
        row = [i for i in page.items if i is not hsn and abs(i.cy - hsn.cy) < max(10, hsn.h) and i.x0 > hsn.x1 - 5]
        if any(QTY_RE.search(i.text) for i in row):
            return Item("Description of Goods", 0.0,
                        [[hsn.x0 - 500, hsn.y0 - 40], [hsn.x0 - 60, hsn.y0 - 40], [hsn.x0 - 60, hsn.y0 - 10], [hsn.x0 - 500, hsn.y0 - 10]])
    return None


def _party_by_gstin(page, left_x1, inv_label):
    """Consignee found by its GSTIN when the "Consignee (Ship to)" / "Buyer (Bill to)" headings were not read.
    Invoices list GSTINs top to bottom: seller, consignee (ship to), buyer (bill to). The consignee is the 2nd of
    three, the 1st when the first two are the same party (ship-to = bill-to and the seller's was unreadable), and the
    2nd of two. -> (lines above the GSTIN, gstin, status) or None."""
    occ = []
    for it in sorted(page.items, key=lambda i: (i.cy, i.x0)):
        if it.x1 > left_x1 + 5 or it.y0 < inv_label.y0 - 60:
            continue
        g = find_gstin(it.text)
        if g[0]:
            occ.append((g[0], g[1], it))
    if len(occ) >= 3:
        pick = occ[1]
    elif len(occ) == 2:
        pick = occ[0] if occ[0][0] == occ[1][0] else occ[1]
    else:
        return None
    value, status, g_item = pick
    h = max(g_item.h, 12)
    above = [i for i in page.items if i is not g_item and i.x1 <= left_x1 + 5 and g_item.cy - 9 * h < i.cy < g_item.cy - 0.4 * h]
    rows = []   # (cy, [items]) from the nearest row upward
    for i in sorted(above, key=lambda i: -i.cy):
        if rows and abs(rows[-1][0] - i.cy) <= max(6, i.h * 0.45):
            rows[-1][1].append(i)
        else:
            rows.append((i.cy, [i]))
    lines, last = [], g_item.cy
    for cy, its in rows:
        text = " ".join(i.text for i in sorted(its, key=lambda i: i.x0))
        if last - cy > 2.4 * h or len(lines) >= 5:
            break                                              # a gap: that is the next block (the seller's)
        if _STOP_ADDR.match(tidy(text)) or re.fullmatch(r"(?i)(gstin\W*uin|pan\W*no|state\W*name)\W*", _letters(text)):
            last = cy
            continue
        lines.append(tidy(text))
        last = cy
    lines.reverse()
    if not lines:
        return None
    return lines, value, status, g_item


def extract(boxes):
    page = Page(boxes)
    fields, extra, warn = {}, {}, []
    seller_addr = buyer_addr = None
    if not page.items:
        return {"fields": {}, "extra": {}, "warnings": ["no text found"]}

    inv_label = page.anchor_any(["invoiceno", "invoicenumber", "invno"])
    ack = next(iter(page.find(r"AckDate")), None)
    cons_lbl = page.anchor_any(["consigneeshipto", "shipto", "deliveryaddressshipto", "shippedto", "consignee"])
    buyer_lbl = page.anchor_any(["buyerbillto", "billto", "billedto", "buyer"], 0.72)
    desc_hdr = page.anchor_any(["descriptionofgoods", "descriptionofgoodsandservices", "particulars", "itemdescription"])
    title = next(iter(page.find(r"^TaxInvoice")), None)
    if desc_hdr is None and inv_label is not None:
        desc_hdr = _goods_anchor(page, inv_label)          # heading unreadable: use the HSN-code row instead

    # left edge of the right-hand column of header boxes (Invoice No., Delivery Note, ...)
    col_lbl = inv_label or next(iter(page.find(r"^DeliveryNote|^Buyer.?sOrder|^DispatchDoc")), None)
    col_x0 = col_lbl.x0 if col_lbl else None

    left_x1 = (col_x0 - 12) if col_x0 is not None else 1e9

    # ---- seller (consignor): the block above the first party label ----
    # (not every invoice has an "Ack Date" or a separate "Consignee (Ship to)" block)
    first_party = min((l.y0 for l in (cons_lbl, buyer_lbl) if l is not None), default=None)
    if first_party is not None and (ack or title or inv_label):
        top = (ack.y1 if ack else title.y1 if title else inv_label.y0) + 4
        block = [i for i in page.region(x1=left_x1, y0=top, y1=first_party - 2)]
        lines = _block_lines(block)
        if lines:
            name, addr, _, gst = _party(lines)
            addr = addr[:4]
            seller_addr = addr
            fields["consignorAddress"] = "\n".join([clean_company(name)] + addr) if name else None
            if gst[0]:
                fields["consignorGstin"] = gst[0]
                w = _gstin_warning("consignorGstin", gst[1])
                if w:
                    warn.append(w)

    # ---- consignee: the "Consignee (Ship to)" block, or (when the invoice has none) the Buyer (Bill to) ----
    # Usually Buyer and Consignee are two blocks stacked one above the other (Buyer's y0 is below
    # Consignee's, or vice versa). Some layouts print them side by side on the same line instead
    # ("Billed to" / "Shipped to" as two columns) - there, the other label's y0 is not "below" this
    # one at all, and bounding the region by it collapses to nothing. Detect that and split
    # left/right by the midpoint between the two labels' columns instead of top/bottom.
    same_row = bool(
        cons_lbl and buyer_lbl and abs(cons_lbl.y0 - buyer_lbl.y0) < max(cons_lbl.h, buyer_lbl.h, 10)
    )

    def _column_bounds(label, other):
        if other.x0 < label.x0:
            return (other.x1 + label.x0) / 2, 1e9
        return -1e9, (label.x1 + other.x0) / 2

    def _inline_party_name(label):
        """A label like "Shipped to : MAYUR ENGINEERS" carries the party's name inline (same
        token as the label itself, found this way when OCR/pdftotext joins a short value onto
        its label), rather than leaving it to the line below as most invoices do."""
        m = re.search(r":\s*(.+)$", label.text)
        return tidy(m.group(1)) if m and len(m.group(1).strip()) > 1 else None

    party_lbl, bottom, region_x0, region_x1 = None, None, -1e9, left_x1
    if cons_lbl:
        party_lbl = cons_lbl
        if same_row:
            bottom = (desc_hdr.y0 - 2) if desc_hdr else cons_lbl.y1 + 260
            region_x0, region_x1 = _column_bounds(cons_lbl, buyer_lbl)
        else:
            bottom = buyer_lbl.y0 - 2 if buyer_lbl else cons_lbl.y1 + 200
    elif buyer_lbl:
        party_lbl = buyer_lbl
        bottom = (desc_hdr.y0 - 2) if desc_hdr else buyer_lbl.y1 + 260
        warn.append("consignee: this invoice has no Ship-to block, so the Buyer (Bill to) was used - please check it")
    if party_lbl:
        block = page.region(x0=region_x0, x1=region_x1, y0=party_lbl.y1 - 1, y1=bottom)
        lines = _block_lines(block)
        inline_name = _inline_party_name(party_lbl)
        if inline_name:
            lines = [inline_name] + lines
        if lines:
            name, addr, mobile, gst = _party(lines)
            buyer_addr = addr
            fields["consigneeAddress"] = "\n".join([name] + addr) if name else None
            if mobile:
                fields["phoneNo"] = mobile
            if gst[0]:
                fields["consigneeGstin"] = gst[0]
                w = _gstin_warning("consigneeGstin", gst[1])
                if w:
                    warn.append(w)
            elif cons_lbl and buyer_lbl and name:
                # The Ship-to block can leave the GSTIN out and print it only under Buyer (Bill to):
                # take it from there when that is the same party.
                if same_row:
                    bx0, bx1 = _column_bounds(buyer_lbl, cons_lbl)
                    bblock = page.region(x0=bx0, x1=bx1, y0=buyer_lbl.y1 - 1,
                                         y1=(desc_hdr.y0 - 2) if desc_hdr else buyer_lbl.y1 + 260)
                else:
                    bblock = page.region(x1=left_x1, y0=buyer_lbl.y1 - 1,
                                         y1=(desc_hdr.y0 - 2) if desc_hdr else buyer_lbl.y1 + 260)
                blines = _block_lines(bblock)
                binline_name = _inline_party_name(buyer_lbl)
                if binline_name:
                    blines = [binline_name] + blines
                if blines:
                    bname, _, _, bgst = _party(blines)
                    if bgst[0] and bname and _letters(bname)[:10] == _letters(name)[:10]:
                        fields["consigneeGstin"] = bgst[0]
                        w = _gstin_warning("consigneeGstin", bgst[1])
                        if w:
                            warn.append(w)

    elif inv_label is not None:
        got = _party_by_gstin(page, left_x1, inv_label)
        if got:
            lines, g_value, g_status, g_item = got
            name, addr, mobile, _ = _party(lines + [g_item.text])
            buyer_addr = addr
            fields["consigneeAddress"] = "\n".join([name] + addr) if name else None
            fields["consigneeGstin"] = g_value
            if mobile:
                fields["phoneNo"] = mobile
            warn.append("consignee: the Consignee / Buyer headings could not be read, so the party was found by its GSTIN - please check it")
            w = _gstin_warning("consigneeGstin", g_status)
            if w:
                warn.append(w)

    # ---- invoice no / date / e-way ----
    val = None
    if inv_label:
        row = page.below(inv_label, max_rows=2.2, x_pad=(-15, 25))
        val = row[0] if row else None
    elif col_lbl:
        h = max(col_lbl.h, 12)
        above = [i for i in page.items if i is not col_lbl and col_lbl.x0 - 15 <= i.x0 <= col_lbl.x0 + 25
                 and col_lbl.y0 - 2.6 * h <= i.y0 < col_lbl.y0 - 0.2 * h]
        val = max(above, key=lambda i: i.y0) if above else None
    if val:
        fields["invoiceNoDate"] = repair_series_slash(clean_invoice_no(val.text), page.items)
        same_row = [i for i in page.items if abs(i.cy - val.cy) < max(10, val.h * 0.8) and i.x0 > val.x0 - 2]
        joined = " ".join(i.text for i in sorted(same_row, key=lambda i: i.x0))
        m = re.search(r"(\d{12})\s*(\d{1,2}\s?-\s?[A-Za-z]{3}\s?-\s?\d{2})", joined)
        if m:
            extra["ewayBill"] = m.group(1)
            fields["invoiceDate"] = to_iso(m.group(2))
        else:
            d = to_iso(joined)
            if d:
                fields["invoiceDate"] = d
            e = re.search(r"\b(\d{12})\b", joined)
            if e:
                extra["ewayBill"] = e.group(1)
    if "invoiceDate" not in fields and ack:
        fields["invoiceDate"] = to_iso(ack.text) or fields.get("invoiceDate")

    # ---- vehicle, LR, destination (right-hand column labels) ----
    veh_lbl = page.anchor_any(["motorvehicleno", "vehicleno", "vehiclenumber", "truckno", "lorryno"])
    if veh_lbl:
        for i in page.below(veh_lbl, max_rows=2.4, x_pad=(-15, 60)):
            m = VEHICLE_RE.search(i.text.upper())
            if m:
                fields["lorryNo"] = "".join(m.groups())
                break
    if "lorryNo" not in fields:
        m = VEHICLE_RE.search(" ".join(i.text.upper() for i in page.items))
        if m:
            fields["lorryNo"] = "".join(m.groups())
            warn.append("lorryNo: found without its label, please verify")

    lr_lbl = page.anchor_any(["billofladinglrrrno", "lrno", "lrrrno", "lorryreceiptno", "grno"])
    if lr_lbl:
        for i in page.below(lr_lbl, max_rows=2.4, x_pad=(-15, 60)):
            m = LR_RE.search(i.text)
            if m:
                extra["lrNo"] = m.group(1)
                d = to_iso(m.group(2))
                if d:
                    fields["biltyDate"] = d
                break

    dest_lbl = page.anchor_any(["destination", "placeofdelivery", "deliveryplace"], 0.85)
    if dest_lbl:
        limit = (veh_lbl.y0 - 3) if veh_lbl else dest_lbl.y1 + 3 * dest_lbl.h
        for i in page.below(dest_lbl, max_rows=2.2, x_pad=(-15, 60)):
            if i.y0 < limit and not _LABELS.search(i.text) and re.search(r"[A-Za-z]{3}", i.text):
                fields["to"] = tidy(i.text).title()
                break

    # ---- totals: the "Total" row that carries a quantity (pieces, kg, ...) ----
    if desc_hdr:
        total_labels = sorted(set(page.find(r"^Total", below=desc_hdr.y1)) | set(_fuzzy_total_labels(page, desc_hdr.y1)),
                              key=lambda i: (i.y0, i.x0))
        for t in total_labels:
            row = [i for i in page.items if abs(i.cy - t.cy) < max(10, t.h * 0.8)]
            joined = " ".join(i.text for i in sorted(row, key=lambda i: i.x0))
            # first quantity in pieces or weight (an area like "1,591.075 SQM" can sit right next to it)
            qty = next((m for m in QTY_RE.finditer(joined)
                        if m.group(2).upper() in _PIECE_UNITS or m.group(2).upper() in _WEIGHT_UNITS), None)
            if not qty:
                continue          # e.g. the tax-summary "Total" row has amounts but no quantity
            unit = qty.group(2).upper()
            if unit in _PIECE_UNITS:
                fields["packages"] = str(int(float(qty.group(1).replace(",", ""))))
            elif unit in _WEIGHT_UNITS:
                fields["actualWt"] = f"{_num(qty.group(1))} {_WEIGHT_UNITS[unit]}"
            # The grand total is printed in the same band as the "Total" label,
            # but photo perspective can shift it up or down by a line, so take
            # the largest money amount in a small band (never a quantity).
            window = [i for i in page.items if t.cy - 26 <= i.cy <= t.cy + 30 and i.x0 > t.x1
                      and not UNIT_WORD.search(i.text)]
            cands = [c for i in window for c in parse_amounts(i.text)]
            if cands:
                v, well_formed = max(cands, key=lambda c: c[0])
                fields["declaredValue"] = str(int(v)) if v == int(v) else f"{v:.2f}"
                if not well_formed:
                    warn.append("declaredValue: the total looked garbled in the photo, please verify")
            break
        if "declaredValue" not in fields:
            # No "Total" row carries a quantity (it only shows the amount): take the first
            # "Total" row below the items - that is the invoice total.
            for t in sorted(set(page.find(r"^Total", below=desc_hdr.y1 + 20)) | set(_fuzzy_total_labels(page, desc_hdr.y1 + 20)),
                            key=lambda i: (i.y0, i.x0)):
                window = [i for i in page.items if t.cy - 26 <= i.cy <= t.cy + 30 and i.x0 > t.x1
                          and not UNIT_WORD.search(i.text)]
                cands = [c for i in window for c in parse_amounts(i.text)]
                if cands:
                    v, well_formed = max(cands, key=lambda c: c[0])
                    fields["declaredValue"] = str(int(v)) if v == int(v) else f"{v:.2f}"
                    if not well_formed:
                        warn.append("declaredValue: the total looked garbled in the photo, please verify")
                    break

        # ---- cross-check the total against "Amount Chargeable (in words)" ----
        words_total = total_from_items(page.items)
        if words_total:
            fmt = lambda v: str(int(v)) if v == int(v) else f"{v:.2f}"
            have = float(fields["declaredValue"]) if fields.get("declaredValue") else None
            if have is None:
                fields["declaredValue"] = fmt(words_total)          # digits unreadable: the words are ordinary English
            elif abs(have - words_total) > 0.5:
                printed = {round(v) for i in page.items for v, _ in parse_amounts(i.text)}
                if round(words_total) in printed:                   # two independent reads agree
                    fields["declaredValue"] = fmt(words_total)
                else:
                    warn.append(f"declaredValue: the amount in words says {fmt(words_total)} but the digits read "
                                f"{fields['declaredValue']} - please check")

        # ---- goods description: a short summary of the item lines ----
        end = None
        for stop in page.find(r"^(OUTPUT|IGST|CGST|Total)", below=desc_hdr.y1 + 20):
            end = stop.y0
            break
        # right edge: the next column header on the same row (item names can be wider than their own
        # header text), but never less than a little past the header
        next_hdr = min((i.x0 for i in page.items if abs(i.cy - desc_hdr.cy) < desc_hdr.h and i.x0 > desc_hdr.x1), default=None)
        region = page.region(x1=max(desc_hdr.x1 + 60, (next_hdr - 4) if next_hdr else 0),   # item names can sit well left of the header text
                             y0=desc_hdr.y1 + 8, y1=(end or desc_hdr.y1 + 600))
        names = [i.text for i in region
                 if re.search(r"(mm|plywood|ply|board|door|block)", i.text, re.I) and re.search(r"[A-Za-z]{3}", i.text)]
        kinds = []
        for n in names:
            low = n.lower()
            kind = ("Block Board" if "block board" in low else "Flush Door" if "door" in low
                    else "Plywood" if "ply" in low else None)
            if kind and kind not in kinds:
                kinds.append(kind)
        if kinds:
            sizes = thicknesses(names)
            fields["description"] = " / ".join(kinds) + (" " + ", ".join(f"{t}mm" for t in sizes) if sizes else "")
        else:
            # any other goods: the item names ("1 ADF R-105" -> "ADF R-105"), up to three
            names_found = []
            for i in region:
                # drop the row number ("1 ADF R-105", "1. RND ..."); OCR sometimes glues it on: "1ADF R-105"
                # (the first item row is always number 1)
                name = re.sub(r"^(?:\d+\.?\s+|1(?=[A-Z]))", "", i.text.strip())
                numbered = bool(re.match(r"^\d+\.?\s*[A-Za-z]", i.text.strip()))
                name = re.sub(r"[-\s]+\d{6,}$", "", name)          # "SODIUM SILICATE-LQ-28391900" -> "...-LQ"
                if (re.search(r"[A-Za-z]{2}", name) and not name.startswith("(") and len(name) <= 40
                        and (numbered or not names_found)
                        and not re.match(r"(?i)(no\.?|sl\b|description|hsn|quantity|rate|per|amount|output|total|round|less\b|add\b|freight|discount|[ics]gst|tax)", name)
                        and name not in names_found):
                    names_found.append(name)
                    if len(names_found) == 3:
                        break
            if names_found:
                fields["description"] = " / ".join(names_found)
        # "(280 BAGS X 25 KGS)" in the item text -> number of packages and how they are packed
        # (several items packed the same way add up: 10 drums + 20 drums = 30 drums)
        packs = [PACKS_RE.search(i.text) for i in region]
        packs = [m for m in packs if m]
        if packs:
            unit = packs[0].group(2).title()
            if len({m.group(2).title() for m in packs}) == 1:
                fields.setdefault("packages", str(sum(int(m.group(1)) for m in packs)))
            else:
                fields.setdefault("packages", packs[0].group(1))
            fields["methodOfPacking"] = unit if unit.endswith("s") else unit + "s"

        # "(80 BAGS X 25 KGS)": packs x kg each is the weight. The printed weight ("2,000.000 KG") often
        # loses its decimal point in a photo and comes out 10x, 100x or 0 off: when it is off by a power
        # of ten from what the packs add up to, trust the packs.
        if packs and all(m.group(4) for m in packs):
            pack_kg = sum(int(m.group(1)) * float(m.group(3)) for m in packs)
            cur = re.match(r"([\d.]+)\s*KG$", fields.get("actualWt", ""))
            cur_kg = float(cur.group(1)) if cur else 0.0
            ratio = cur_kg / pack_kg if pack_kg else 0
            if pack_kg and "actualWt" in fields and (not cur_kg or any(abs(ratio / p - 1) < 0.02 for p in (10, 100, 1000, 0.1, 0.01, 0.001))):
                fields["actualWt"] = f"{_num(str(pack_kg))} KG"

        # No quantity on the "Total" row (it only shows the amount): add up the item lines instead,
        # when they are all in the same unit.
        if "actualWt" not in fields:
            lo, hi = desc_hdr.y1 + 8, (end or desc_hdr.y1 + 600)
            # Restrict to the Quantity column itself. Without this, a per-item "Rate per KG/KGS"
            # cell (e.g. "65.00 KGS") that happens to be OCR'd/joined as one token gets counted as
            # a second weight quantity alongside the real one, inflating the sum - seen in practice
            # on a two-line invoice where only one row's rate+unit were close enough to merge into
            # a single word, adding an extra ~65 kg that isn't part of the actual weight at all.
            qty_hdr = page.anchor_any(["quantity", "qty"])
            x_lo, x_hi = desc_hdr.x1, 1e9
            if qty_hdr:
                # Column boundaries sit midway between adjacent header labels - a column's own
                # values can start well left of its header word (right-aligned numbers, a wider
                # cell than its label), so splitting on the header words' own x0 is too tight.
                row = sorted((i for i in page.items if abs(i.cy - qty_hdr.cy) < max(qty_hdr.h, 10)), key=lambda i: i.x0)
                prev_col = max((i.x0 for i in row if i.x0 < qty_hdr.x0), default=None)
                next_col = min((i.x0 for i in row if i.x0 > qty_hdr.x0 + qty_hdr.h), default=None)
                x_lo = (prev_col + qty_hdr.x0) / 2 if prev_col is not None else desc_hdr.x1
                x_hi = (qty_hdr.x0 + next_col) / 2 if next_col is not None else 1e9
            qtys = [m for i in page.items if x_lo <= i.x0 <= x_hi and lo <= i.cy <= hi for m in [QTY_RE.fullmatch(i.text.strip())] if m]
            wts = [m for m in qtys if m.group(2).upper() in _WEIGHT_UNITS]
            if wts and len({_WEIGHT_UNITS[m.group(2).upper()] for m in wts}) == 1 and len(wts) == len(qtys):
                total = sum(float(m.group(1).replace(",", "")) for m in wts)
                fields["actualWt"] = f"{_num(str(total))} {_WEIGHT_UNITS[wts[0].group(2).upper()]}"

    # from / to: the towns the two addresses end in (a printed Destination wins)
    if seller_addr and not fields.get("from"):
        fields["from"] = city_of(seller_addr)
    if buyer_addr and not fields.get("to"):
        fields["to"] = city_of(buyer_addr)
    elif buyer_addr and _is_state(fields.get("to") or ""):
        # the printed Destination is only a state ("PUNJAB"): the town in the address is more useful
        fields["to"] = city_of(buyer_addr) or fields["to"]

    # A page with none of the labels an invoice has ("Invoice No.", "Description of Goods", "Buyer / Bill to")
    # is not an invoice page (the e-way bill page of a PDF, say). Reading it by position only produces made-up
    # values (an address, a lorry number), so fill nothing and say why.
    if not (inv_label or desc_hdr or buyer_lbl):
        if any(fields.values()):
            warn.append("this page does not look like an invoice (no invoice number, goods or buyer heading), so nothing was filled in")
        fields, extra = {}, {}

    fields = {k: v for k, v in fields.items() if v}
    anchors = sum(1 for a in (inv_label, cons_lbl, buyer_lbl, desc_hdr, veh_lbl) if a is not None)
    anchor_names = [n for n, a in (("invoice", inv_label), ("consignee", cons_lbl), ("buyer", buyer_lbl),
                                   ("goods", desc_hdr), ("vehicle", veh_lbl)) if a is not None]
    return {"fields": fields, "extra": extra, "warnings": warn, "tilt": round(page.tilt, 2), "anchors": anchors,
            "anchor_names": anchor_names}
