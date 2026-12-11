"""Stub care tools. They do nothing, on purpose: the prototype has no care database, phone or family channel."""
from pipecat.adapters.llm.schemas.function_schema import FunctionSchema
from pipecat.adapters.llm.schemas.tools_schema import ToolsSchema

NOT_DONE = {"status": "not_done", "reason": "Test prototype: nothing was saved or sent and nobody was contacted."}

_TOOLS = {
    "note_medicine_report": ("The person says they took or did not take a medicine.", {"words": "What they said"}),
    "ask_to_share_with_family": ("The person asks for family to know or to stop knowing something.", {"words": "What they said"}),
    "raise_family_alert": ("The person asks for help from family.", {"words": "What they said"}),
}

SCHEMA = ToolsSchema(standard_tools=[
    FunctionSchema(name=name, description=text, properties={k: {"type": "string", "description": v} for k, v in props.items()}, required=list(props))
    for name, (text, props) in _TOOLS.items()
])


def register(llm, state):
    async def stub(params):
        state.record("stub_tool", tool=params.function_name)
        await params.result_callback(NOT_DONE)

    for name in _TOOLS:
        llm.register_function(name, stub)
