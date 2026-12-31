"""사이트 글꼴(docs/fonts, docs/css/font.css)을 만든다. 글꼴을 바꿀 때만 실행한다.

  uvx --from "fonttools[woff]==4.60.1" python tools/font.py <PretendardVariable.ttf>

원본: https://github.com/orioncactus/pretendard v1.3.9의 packages/pretendard/dist/public/variable (SIL OFL 1.1)
굵기를 400~700으로 줄이고 두 파일로 나눈다.
  awsq-sans.woff2       지금 사이트에 나오는 글자. 처음에 받는다.
  awsq-sans-more.woff2  나머지 자주 쓰는 한글(KS X 1001). 그런 글자가 화면에 나올 때만 받는다.
고친 글꼴에는 원래 이름(Reserved Font Name)을 쓸 수 없어 이름을 AWSQ Sans로 바꾼다.
"""
import hashlib
import sys
from pathlib import Path

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

DOCS = Path(__file__).resolve().parent.parent / "docs"
NAME = "AWSQ Sans"


def ksx1001():
    return {ord(bytes([a, b]).decode("euc-kr")) for a in range(0xB0, 0xC9) for b in range(0xA1, 0xFF)}


def site():
    files = [DOCS / "index.html", *(DOCS / "js").glob("*.js"), *(DOCS / "data").glob("*.js")]
    text = {ord(c) for c in "".join(f.read_text("utf-8") for f in files)}
    # 자모(ㄱ~ㅣ)는 한글을 입력하는 동안 보인다.
    return text | {*range(0x20, 0x7F), *range(0xA0, 0x100), *range(0x3131, 0x3164)}


def ranges(codes):
    out = []
    for c in sorted(codes):
        if out and out[-1][1] == c - 1:
            out[-1][1] = c
        else:
            out.append([c, c])
    return ",".join(f"U+{a:X}" + (f"-{b:X}" if b > a else "") for a, b in out)


def save(source, codes, name):
    font = TTFont(source)
    opt = Options()
    opt.layout_features = ["kern", "mark", "mkmk", "ccmp", "locl", "calt", "tnum"]
    opt.name_IDs = [0, 1, 2, 3, 4, 5, 6, 13, 14, 16, 17]
    opt.notdef_outline = True
    sub = Subsetter(opt)
    sub.populate(unicodes=codes)
    sub.subset(font)  # 글자를 먼저 줄여야 굵기 줄이기가 빠르다
    font = instancer.instantiateVariableFont(font, {"wght": (400, 400, 700)})
    # 저작권(0)과 라이선스(13, 14)만 원래 문구를 남기고, 굵기별 이름까지 모두 바꾼다.
    for rec in list(font["name"].names):
        old = rec.toUnicode()
        if rec.nameID in (0, 13, 14) or "Pretendard" not in old:
            continue
        new = old.replace("PretendardVariable", NAME.replace(" ", "")).replace("Pretendard Variable", NAME).replace("Pretendard", NAME)
        font["name"].setName(new, rec.nameID, rec.platformID, rec.platEncID, rec.langID)
    font.flavor = "woff2"
    path = DOCS / "fonts" / name
    path.parent.mkdir(exist_ok=True)
    font.save(path)
    print(f"{name}: {len(codes)} chars, {path.stat().st_size / 1024:.0f}KB")
    return f"../fonts/{name}?v={hashlib.sha256(path.read_bytes()).hexdigest()[:10]}"


def main(source):
    have = set(TTFont(source).getBestCmap())
    first = site() & have
    more = (ksx1001() & have) - first
    face = "@font-face {{ font-family: \"AWSQ Sans\"; font-weight: 400 700; font-display: swap; src: url(\"{}\") format(\"woff2\");{} }}\n"
    # 범위가 겹치면 뒤에 적은 글꼴이 이긴다. 그래서 첫 글꼴에는 범위를 적지 않아도 된다.
    css = "/* tools/font.py가 만든다. Pretendard(SIL OFL 1.1)를 줄여 이름을 바꾼 글꼴. licenses/pretendard.txt */\n"
    css += face.format(save(source, first, "awsq-sans.woff2"), "")
    css += face.format(save(source, more, "awsq-sans-more.woff2"), f" unicode-range: {ranges(more)};")
    (DOCS / "css" / "font.css").write_text(css, "utf-8", newline="\n")


main(sys.argv[1])
