"""Cross-read in memory. This is an optional test dependency only."""
import base64
import io
import json
import sys

import pyembroidery as emb


request = json.load(sys.stdin)
fmt = request["format"]
settings = {"trims": True, "trim_distance": None}
if "bytes" in request:
    data = base64.b64decode(request["bytes"])
else:
    design = emb.EmbPattern()
    design.metadata("name", "Sample")
    for colour in request["threads"]:
        design.add_thread({"hex": colour, "description": "Thread " + colour})
    for x, y, kind in request["points"]:
        command = [emb.STITCH, emb.JUMP, emb.TRIM, emb.COLOR_CHANGE][kind]
        design.add_stitch_absolute(command, x, y)
    design.end()
    stream = io.BytesIO()
    getattr(emb, "write_" + fmt)(design, stream, {
        **settings, "encode": False, "version": request["version"],
    })
    data = stream.getvalue()

pattern = getattr(emb, "read_" + fmt)(io.BytesIO(data), settings)
commands = {emb.STITCH: 0, emb.JUMP: 1, emb.TRIM: 2, emb.COLOR_CHANGE: 3, emb.STOP: 3}
print(json.dumps({
    "bytes": base64.b64encode(data).decode(),
    "points": [[x, y, commands[c]] for x, y, c in pattern.stitches if c != emb.END],
    "threads": [t.hex_color() for t in pattern.threadlist],
    "images": [len(value[0]) for key, value in pattern.extras.items() if key.startswith("pec_graphic_")],
}))
