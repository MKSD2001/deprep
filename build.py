"""Turns content/*.md into data/content.js.  Run:  python build.py
Edit the Markdown in content/, re-run, refresh the browser."""
import re, json, html, pathlib, sys
ROOT = pathlib.Path(__file__).parent
C = ROOT / "content"
ORDER = ["sql", "patterns", "traps", "python", "pyspark", "databricks", "snowflake", "dbt", "fabric", "design"]

KW = {
 "sql": "select from where group by order having join left right full outer inner cross on as with recursive union all distinct case when then else end and or not in is null exists between like limit offset over partition rows range groups preceding following unbounded current row insert into values update set delete merge using matched create replace table view temp temporary if primary key foreign references alter add column drop truncate qualify pivot unpivot for asc desc intersect except lateral flatten explain analyze cluster optimize vacuum zorder schedule warehouse stream task dynamic materialized streaming copy file_format stage pipe clone at before undrop return returns language function procedure declare begin commit rollback top apply filter nulls first last constraint default grant to role use database schema show describe exec window semi anti ilike cast try_cast interval live expect violation refresh".split(),
 "python": "def return if elif else for while in not and or is None True False import from as with try except finally raise class lambda yield pass break continue global nonlocal assert async await del".split(),
}
KW["yaml"] = ["true", "false", "null"]
KW["bash"] = []
def hl(code, lang):
    lang = {"py": "python", "yml": "yaml", "jinja": "sql"}.get(lang, lang)
    if lang not in KW: return html.escape(code, quote=False)
    com = {"sql": r"--[^\n]*|/\*.*?\*/|\{#.*?#\}", "python": r"\#[^\n]*", "yaml": r"\#[^\n]*", "bash": r"(?:^|(?<=\s))\#[^\n]*"}[lang]
    s = r'"""(?:.|\n)*?"""|' if lang == "python" else ""
    s += r"'(?:[^'\n\\]|\\.)*'" + (r'|"(?:[^"\n\\]|\\.)*"' if lang != "sql" else "")
    rx = re.compile(rf"(?P<c>{com})|(?P<s>{s})|(?P<j>\{{\{{.*?\}}\}}|\{{%.*?%\}})|(?P<n>\b\d+(?:\.\d+)?\b)|(?P<w>[A-Za-z_]\w*)", re.S | re.M)
    out, pos = [], 0
    kws = set(KW[lang])
    for m in rx.finditer(code):
        out.append(html.escape(code[pos:m.start()], quote=False)); pos = m.end()
        t = html.escape(m.group(), quote=False); k = m.lastgroup
        if k == "w":
            w = m.group()
            k = "k" if (w.lower() if lang == "sql" else w) in kws else None
        out.append(f'<i class="{k}">{t}</i>' if k else t)
    out.append(html.escape(code[pos:], quote=False))
    return "".join(out)

def inline(t):
    parts = re.split(r"(`[^`]+`)", t)
    r = []
    for p in parts:
        if len(p) > 2 and p[0] == p[-1] == "`": r.append("<code>" + html.escape(p[1:-1], quote=False) + "</code>")
        else: r.append(re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", html.escape(p, quote=False)))
    return "".join(r)

def fence(info, code):
    lang, *flags = (info or "text").split()
    run = "run" in flags
    b = '<button data-act="copy">Copy</button>'
    if run: b = '<button data-act="try">Try it live</button>' + b
    name = {"sql": "SQL", "python": "Python", "yaml": "YAML", "bash": "Shell", "jinja": "dbt SQL", "text": "Text"}.get(lang, lang)
    label = " ".join(flags[flags.index("run")+1:] if run else flags) or name
    return f'<figure class="code"><figcaption><span>{html.escape(label)}</span><span>{b}</span></figcaption><pre tabindex="0"><code>{hl(code, lang)}</code></pre></figure>'

def md(text):
    lines, out, i = text.strip("\n").split("\n"), [], 0
    while i < len(lines):
        l = lines[i]
        if l.startswith("```"):
            j = i + 1
            while not lines[j].startswith("```"): j += 1
            out.append(fence(l[3:].strip(), "\n".join(lines[i+1:j]))); i = j + 1
        elif l.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                rows.append([c.strip().replace("\x01", "|") for c in lines[i].replace(r"\|", "\x01").strip("|").split("|")]); i += 1
            h, body = rows[0], rows[2:]
            for r in body: assert len(r) == len(h), f"table width: {r}"
            out.append('<div class="tw"><table class="stack"><thead><tr>' + "".join(f"<th>{inline(c)}</th>" for c in h) + "</tr></thead><tbody>" +
              "".join("<tr>" + "".join(f'<td data-l="{html.escape(h[k])}">{inline(c)}</td>' for k, c in enumerate(r)) + "</tr>" for r in body) + "</tbody></table></div>")
        elif l.startswith("- "):
            it = []
            while i < len(lines) and lines[i].startswith("- "): it.append(f"<li>{inline(lines[i][2:])}</li>"); i += 1
            out.append("<ul>" + "".join(it) + "</ul>")
        elif not l.strip(): i += 1
        else:
            p = []
            while i < len(lines) and lines[i].strip() and not re.match(r"```|\||- ", lines[i]): p.append(lines[i]); i += 1
            out.append(f"<p>{inline(' '.join(p))}</p>")
    return "".join(out)

def sections(text, mark):
    """Split on heading marker, ignoring fenced code."""
    res, cur, inf = [], None, False
    for l in text.split("\n"):
        if l.startswith("```"): inf = not inf
        if not inf and l.startswith(mark + " "): cur = [l[len(mark)+1:].strip(), []]; res.append(cur)
        elif cur: cur[1].append(l)
    assert not inf, "unclosed code fence"
    return [(a, "\n".join(b).strip("\n")) for a, b in res]

def parse_quiz(text):
    qs = []
    for q, body in sections(text, "?"):
        opts, exp, rest = [], "", []
        inf = False
        for l in body.split("\n"):
            if l.startswith("```"): inf = not inf
            if inf or l.startswith("```"): rest.append(l)
            elif l[:2] in ("- ", "+ "): opts.append([inline(l[2:]), l[0] == "+"])
            elif l.startswith("> "): exp += l[2:] + " "
            elif l.strip(): raise SystemExit(f"stray quiz line: {l}")
        assert sum(o[1] for o in opts) == 1 and len(opts) >= 3 and exp, f"bad quiz item: {q}"
        assert len({o[0] for o in opts}) == len(opts), f"duplicate option: {q}"
        qs.append({"q": inline(q), "code": md("\n".join(rest)) if rest else "", "o": opts, "e": inline(exp.strip())})
    return qs

def module(id):
    text = (C / f"{id}.md").read_text("utf8")
    title, group, blurb = [x.strip() for x in text.split("\n", 1)[0].lstrip("# ").split("|")]
    s = dict(sections(text, "##"))
    m = {"id": id, "title": title, "group": group, "blurb": blurb}
    m["lessons"] = [{"t": t, "h": md(b)} for t, b in sections(s["LESSONS"], "###")]
    m["cheat"] = []
    for t, b in sections(s["CHEAT"], "###"):
        rows = []
        for l in b.split("\n"):
            if l.strip():
                k, v = l.split(" :: ", 1); rows.append([inline(k), inline(v)])
        m["cheat"].append({"t": t, "rows": rows})
    m["traps"] = []
    for t, b in sections(s["TRAPS"], "###"):
        w, r = re.split(r"^RIGHT:?\s*$", b, flags=re.M)
        w, y = re.split(r"^WHY:", w, flags=re.M)
        m["traps"].append({"t": inline(t), "w": md(w), "y": inline(" ".join(y.split())), "r": md(r)})
    m["qa"] = [{"q": inline(q), "a": md(a)} for q, a in sections(s["QA"], "Q:")]
    m["quiz"] = parse_quiz(s["QUIZ"])
    n = {k: len(m[k]) for k in ("lessons", "cheat", "traps", "qa", "quiz")}
    floor = {"lessons": 5, "cheat": 3, "traps": 5, "qa": 10, "quiz": 8}
    short = [k for k in floor if n[k] < floor[k]]
    print(f"{id:11}", n, "  <-- BELOW FLOOR " + str(short) if short else "")
    return m

def problems():
    out = []
    for t, b in sections((C / "problems.md").read_text("utf8"), "###"):
        title, level, topic = [x.strip() for x in t.split("|")]
        body, sol = re.search(r"^(.*?)```sql\n(.*?)\n```", b, re.S).groups()
        prompt, hint = body.split("HINT:")
        out.append({"t": title, "level": level, "topic": topic, "p": md(prompt), "hint": inline(hint.strip()), "sol": sol, "solh": hl(sol, "sql"), "ordered": "ORDERED" in b})
    return out

if __name__ == "__main__":
    ids = [i for i in ORDER if (C / f"{i}.md").exists()]
    pages = {p: [{"t": t, "h": md(b)} for t, b in sections((C / f"{p}.md").read_text("utf8"), "##")] for p in ("compare", "path") if (C / f"{p}.md").exists()}
    data = {"modules": [module(i) for i in ids], "problems": problems() if (C/"problems.md").exists() else [],
            "puzzles": parse_quiz((C / "puzzles.md").read_text("utf8")) if (C/"puzzles.md").exists() else [],
            "seed": (C / "seed.sql").read_text("utf8"), **pages}
    (ROOT / "data").mkdir(exist_ok=True)
    (ROOT / "data/content.js").write_text("window.DATA=" + json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("</", "<\\/") + ";\n", "utf8")
    t = lambda k: sum(len(m[k]) for m in data["modules"])
    print("TOTAL lessons", t("lessons"), "traps", t("traps"), "Q&A", t("qa"), "quiz", t("quiz"), "problems", len(data["problems"]), "puzzles", len(data["puzzles"]))
