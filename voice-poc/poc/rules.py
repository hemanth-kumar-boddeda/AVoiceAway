"""Who gets the floor. Pure text rules; emergency and stop detection come from the existing TypeScript (classify.mjs)."""
import unicodedata

BACKCHANNELS = frozenset(
    unicodedata.normalize("NFC", w)
    for w in (
        "హా హాఁ హ హ్మ్ హ్మ్మ్ ఊ ఊఁ ఊహూ అవును ఔను ఆ ఆఁ ఆహా ఓహో సరే అలాగా అలాగే అండి ఓకే "
        "हाँ हां हा हम्म हूँ हूं अच्छा अच्छे जी ठीक है ओह ओके "
        "hmm hm mm mhm uh huh ha haa haan han ok okay yes yeah yep achha acha accha theek thik hai avunu aha oh sare ji"
    ).split()
)
# Thinking noises only. "హా", "అవును", "సరే" and "yes" stay answers.
HESITATIONS = frozenset(unicodedata.normalize("NFC", w) for w in "ఆ ఆఁ ఊ ఊఁ హ్మ్ హ్మ్మ్ हम्म हूँ हूं hmm hm mm uh".split())


def words(text: str) -> list[str]:
    """Lower-cased words; keeps combining marks, which the regex word class would split Telugu and Hindi on."""
    text = unicodedata.normalize("NFC", text).lower()
    return "".join(c if unicodedata.category(c)[0] in "LMN" or c in "‌‍" else " " for c in text).split()


def content_words(text: str) -> list[str]:
    return [w for w in words(text) if w not in BACKCHANNELS]


def _contiguous(part: list[str], whole: list[str]) -> bool:
    return any(whole[i : i + len(part)] == part for i in range(len(whole) - len(part) + 1))


def decide(text: str, *, over_bot: bool, final: bool, bot_text: str, urgent: bool, control: str | None) -> str:
    """"take" the floor (interrupting if the bot is speaking), "ignore", or "wait" for a longer partial.

    over_bot: the words overlap a reply that is being prepared or played (or its short echo tail).
    """
    said = words(text)
    if not said:
        return "ignore"
    if not over_bot:
        # A lone "ఆ" after a statement or a stop is not a request for another reply.
        if "?" not in bot_text and all(w in HESITATIONS for w in said):
            return "ignore" if final else "wait"
        return "take"
    spoken = words(bot_text)
    if urgent or control:
        # Never suppress a single word. Only a run of the bot's own words counts as echo here.
        return "ignore" if len(said) >= 2 and _contiguous(said, spoken) else "take"
    # shortcut: a person repeating the bot's words while it talks is dropped too; needs audio-level echo scoring to tell apart.
    if all(w in spoken for w in said):
        return "ignore"
    content = content_words(text)
    if not content:
        return "ignore"
    if not final and len(content) == 1 and any(b.startswith(content[0]) for b in BACKCHANNELS):
        return "wait"
    return "take"
