"""Is the person finished? Pure text rules for how long to wait after the last word before the words go to the app.

The speech service only knows about silence. People pause mid-thought ("నేను నిన్న... అప్పుడు...") and answer fast when done ("అవును."),
so the wait follows the words: longer after a connector, a trailing comma or a thinking sound, short after a finished sentence.
Never used to decide what a sentence MEANS: the app still checks every medicine report and waits for an explicit yes.
"""
import unicodedata

from poc.rules import HESITATIONS, words

# Words after which a sentence is not over. Connectors and fillers in Telugu, Hindi and English (romanised too: Tenglish, Hinglish).
CONNECTORS = frozenset(
    unicodedata.normalize("NFC", w)
    for w in (
        "అప్పుడు అంటే కానీ మరి ఇంకా ఆ తర్వాత అందుకే ఎందుకంటే అయితే మరియు ఇంకొక్క "
        "और लेकिन तो मतलब कि फिर वो क्योंकि जैसे पर "
        "and but so because then like well um uh actually also or if when while "
        "ante kani mari inka appudu tarvata aur lekin toh matlab phir"
    ).split()
)
FINAL_MARKS = (".", "?", "!", "।", "？", "!")
UNFINISHED_MARKS = (",", "…", "...", "-", "—", ";")

FINISHED_HOLD_S = 0.15  # a clearly finished sentence goes at once; the speech service has already waited for its silence
DEFAULT_HOLD_S = 0.5
UNFINISHED_HOLD_S = 1.6  # a thinking pause, not an end
MAX_HOLD_S = 2.0


def last_word(text: str) -> str:
    ws = words(text)
    return ws[-1] if ws else ""


def unfinished(text: str) -> bool:
    t = unicodedata.normalize("NFC", text).strip()
    if not t:
        return False
    if t.endswith(UNFINISHED_MARKS):
        return True
    last = last_word(t)
    return last in HESITATIONS or last in CONNECTORS


def finished(text: str) -> bool:
    t = text.strip()
    return bool(t) and t.endswith(FINAL_MARKS) and not unfinished(t)


def hold_seconds(text: str, base: float = DEFAULT_HOLD_S) -> float:
    """How long after the last word to wait before sending `text`. `base` is the configured grace."""
    if unfinished(text):
        return min(MAX_HOLD_S, max(UNFINISHED_HOLD_S, base))
    if finished(text):
        return min(base, FINISHED_HOLD_S)
    return base


def only_thinking_sounds(text: str) -> bool:
    ws = words(text)
    return bool(ws) and all(w in HESITATIONS for w in ws)


def without_thinking_sounds(text: str) -> str:
    """"BP tablet హ్మ్ వేసుకున్నాను" reaches the app as "BP tablet వేసుకున్నాను"."""
    return " ".join(p for p in text.split() if not only_thinking_sounds(p))
