"""The stop rule for a paid run."""
from poc.watch import reason_to_stop


def rows(*events):
    return [{"event": e} for e in events]


def test_recovered_trouble_is_only_logged():
    assert reason_to_stop(rows("session_start", "llm_retry", "llm_cut_short", "llm_gave_up", "bot_stopped", "turn_cap_reached"), "") is None


def test_the_second_apology_stops_after_it_has_been_spoken():
    seen = rows("llm_gave_up", "bot_stopped", "llm_gave_up")
    assert reason_to_stop(seen, "") is None, "let the apology finish"
    assert reason_to_stop(seen + rows("bot_stopped"), "")
    assert reason_to_stop(seen, "", waited_s=10), "but do not wait for ever"


def test_unrecovered_errors_stop_at_once():
    assert reason_to_stop(rows("error"), "")
    assert reason_to_stop([], "Traceback (most recent call last):")
    assert reason_to_stop([], "WARNING | something minor") is None
