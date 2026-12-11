import pytest

from poc.rules import decide

BOT = "అయ్యో, ఎప్పటి నుంచి ఇలా ఉందండి"


def d(text, *, over=True, final=True, bot=BOT, urgent=False, control=None):
    return decide(text, over_bot=over, final=final, bot_text=bot, urgent=urgent, control=control)


@pytest.mark.parametrize("text", ["హా", "హ్మ్", "అవును", "అవును.", "हाँ", "अच्छा", "ठीक है", "hmm", "ok", "హా హా", "సరే అండి"])
def test_acknowledgement_over_bot_does_not_interrupt(text):
    assert d(text) == "ignore"


@pytest.mark.parametrize("text", ["అవును", "హా", "yes"])
def test_acknowledgement_is_an_answer_when_bot_is_silent(text):
    assert d(text, over=False) == "take"


@pytest.mark.parametrize("text", ["ఆగు", "ఆపు", "wait", "stop", "रुको"])
def test_one_word_stop_command_interrupts(text):
    assert d(text, control="pause") == "take"


def test_stop_command_interrupts_even_if_the_bot_just_said_that_word():
    assert d("ఆగు", bot="సరే ఆగు అని చెప్పండి", control="pause") == "take"


def test_one_word_emergency_interrupts():
    assert d("బచావో", urgent=True) == "take"


@pytest.mark.parametrize("text", ["కాదు", "లేదు", "no", "హా కానీ నొప్పి"])
def test_real_content_interrupts_without_a_word_minimum(text):
    assert d(text) == "take"


def test_bots_own_words_coming_back_are_ignored():
    assert d("ఎప్పటి నుంచి ఇలా") == "ignore"


def test_echo_of_the_bots_own_emergency_guidance_is_ignored():
    assert d("call 112", bot="Please call 112 now", urgent=True) == "ignore"


def test_half_heard_acknowledgement_waits_for_more():
    assert d("అవు", final=False) == "wait"
    assert d("అవు", final=True) == "take"


def test_nothing_heard_is_ignored():
    assert d("  ... ", over=False) == "ignore"


@pytest.mark.parametrize("text", ["ఆ.", "హ్మ్", "ఊ", "hmm"])
def test_a_lone_hesitation_sound_is_not_a_turn_unless_the_bot_asked(text):
    assert d(text, over=False, bot="అలా చేయండి మరి.") == "ignore"
    assert d(text, over=False, bot="") == "ignore"
    assert d(text, over=False, final=False, bot="") == "wait"
    assert d(text, over=False, bot="భోజనం చేశారా?") == "take"


@pytest.mark.parametrize("text", ["ఆహా", "ఓహో", "హ్మ్", "హా ఆహా", "ఓహో సరే", "అలాగా", "ఓహో అండి", "haan achha", "अच्छा जी", "hmm okay"])
def test_telugu_hindi_english_acknowledgements_never_interrupt_a_reply(text):
    assert d(text) == "ignore"


@pytest.mark.parametrize("text, control", [("ఆహా ఆగు", "pause"), ("ఓహో ఒక్క నిమిషం", "pause"), ("హ్మ్ ఆగండి", "pause")])
def test_an_acknowledgement_followed_by_a_stop_still_stops(text, control):
    assert d(text, control=control) == "take"


@pytest.mark.parametrize("text", ["ఆహా కానీ నాకు నొప్పిగా ఉంది", "ఓహో మరి మందు", "హ్మ్ కాదు sugar tablet", "అవును కానీ లేదు"])
def test_an_acknowledgement_that_goes_on_to_say_something_is_an_interruption(text):
    assert d(text) == "take"


@pytest.mark.parametrize("text", ["ఓహో", "ఆహా", "హ్మ్"])
def test_a_half_heard_acknowledgement_over_a_reply_waits_rather_than_cutting_it_off(text):
    assert d(text[:-1] or text, final=False) in ("wait", "ignore")
