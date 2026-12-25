"""Build the standalone page using Python 3.9+ and its standard library."""
import base64
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent

def encoded(path):
    return base64.b64encode((ROOT / path).read_bytes()).decode("ascii")

def bundle_modules():
    modules = {}
    for name in json.loads((ROOT / "modules.json").read_text(encoding="utf-8")):
        if name != "tier-interface.js":
            modules[name] = encoded(name)
            continue
        artwork = json.loads((ROOT / "popups/windows.json").read_text(encoding="utf-8"))
        for item in artwork:
            item["src"] = "data:image/png;base64," + encoded("popups/" + item.pop("file"))
        code = (ROOT / name).read_text(encoding="utf-8-sig")
        marker = "/* REFERENCE_WINDOWS */ []"
        if code.count(marker) != 1:
            raise ValueError("Missing popup placeholder in tier-interface.js")
        code = code.replace(marker, json.dumps(artwork, separators=(",", ":")))
        modules[name] = base64.b64encode(code.encode("utf-8")).decode("ascii")
    return json.dumps(modules).encode("ascii")

def expand(match):
    token = match[1].decode("utf-8")
    if token == "modules":
        return bundle_modules()
    kind, path = token.split(":", 1)
    if kind == "asset":
        return encoded(path).encode("ascii")
    if kind == "file":
        return (ROOT / path).read_bytes()
    raise ValueError(token)

if __name__ == "__main__":
    template = (ROOT / "index.template.html").read_bytes()
    html = re.sub(rb"{{([^{}]+)}}", expand, template)
    output = ROOT.parent / "Nightshift.html"
    output.write_bytes(html)
    print(output)
