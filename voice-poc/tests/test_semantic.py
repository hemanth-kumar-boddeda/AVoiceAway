import pytest

from poc.semantic import DEFAULT_HOLD_S, FINISHED_HOLD_S, UNFINISHED_HOLD_S, finished, hold_seconds, only_thinking_sounds, unfinished, without_thinking_sounds


@pytest.mark.parametrize("text", ["నేను నిన్న...", "నేను నిన్న మార్కెట్ కి వెళ్ళాను, అప్పుడు", "I went to the market and", "main kal gaya lekin", "मैं कल गया और",
                                  "BP tablet హ్మ్", "so,", "అంటే"])
def test_a_thought_that_trails_off_is_not_finished(text):
    assert unfinished(text) and hold_seconds(text) == UNFINISHED_HOLD_S


@pytest.mark.parametrize("text", ["అవును.", "BP tablet వేసుకున్నాను.", "I took it.", "मैंने ले ली।", "మందు వేసుకున్నారా?", "చాలా బాగుంది!"])
def test_a_finished_sentence_goes_quickly(text):
    assert finished(text) and hold_seconds(text) == FINISHED_HOLD_S


def test_unknown_endings_use_the_configured_grace():
    assert hold_seconds("BP tablet వేసుకున్నాను") == DEFAULT_HOLD_S
    assert hold_seconds("BP tablet వేసుకున్నాను", base=0.8) == 0.8


def test_a_connector_inside_a_sentence_does_not_matter_only_the_ending():
    assert not unfinished("నేను కానీ మందు వేసుకున్నాను.")


def test_a_question_that_ends_with_a_connector_word_is_still_unfinished_text():
    assert unfinished("ఏం చేయాలి మరి")


def test_thinking_sounds_are_removed_before_sending_but_yes_is_kept():
    assert only_thinking_sounds("హ్మ్") and not only_thinking_sounds("అవును") and not only_thinking_sounds("హా")
    assert without_thinking_sounds("BP tablet హ్మ్ వేసుకున్నాను") == "BP tablet వేసుకున్నాను"
    assert without_thinking_sounds("అవును") == "అవును"


def test_the_safety_critical_negation_is_never_removed():
    assert without_thinking_sounds("వేసుకోలేదు") == "వేసుకోలేదు"
    assert without_thinking_sounds("కాదు ఊ no") == "కాదు no"
