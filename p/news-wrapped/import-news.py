#!/usr/bin/env python3
"""Refresh a bounded snapshot of 12 Wikipedia current-events monthly pages.

No runtime API, credentials, packages or page-by-page article crawling. The
linked reporting remains at its original publisher. See README.md for scope.
"""
import argparse
import calendar
import hashlib
import json
import re
import time
from datetime import date, datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlparse
from urllib.request import Request, urlopen


class Element:
    def __init__(self, tag="root", attrs=(), parent=None):
        self.tag, self.attrs, self.parent = tag, dict(attrs), parent
        self.children = []

    def has(self, name):
        return name in self.attrs.get("class", "").split()

    def all(self, predicate, skip_lists=False):
        for child in self.children:
            if isinstance(child, Element):
                if skip_lists and child.tag in ("ul", "ol"):
                    continue
                if predicate(child):
                    yield child
                yield from child.all(predicate, skip_lists)

    def text(self, skip_lists=False, skip_sources=False):
        if skip_lists and self.tag in ("ul", "ol"):
            return ""
        if skip_sources and self.has("external"):
            return ""
        return "".join(c.text(skip_lists, skip_sources) if isinstance(c, Element) else c for c in self.children)


class Document(HTMLParser):
    VOID = {"area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"}

    def __init__(self, html):
        super().__init__(convert_charrefs=True)
        self.root = Element()
        self.stack = [self.root]
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        el = Element(tag, attrs, self.stack[-1])
        self.stack[-1].children.append(el)
        if tag not in self.VOID:
            self.stack.append(el)

    def handle_endtag(self, tag):
        for i in range(len(self.stack) - 1, 0, -1):
            if self.stack[i].tag == tag:
                del self.stack[i:]
                break

    def handle_data(self, data):
        self.stack[-1].children.append(data)


REGION_WORDS = {
    "Africa": "Algeria;Angola;Benin;Botswana;Burkina Faso;Burundi;Cameroon;Cape Verde;Central African Republic;Chad;Comoros;Congo;Djibouti;Egypt;Equatorial Guinea;Eritrea;Eswatini;Ethiopia;Gabon;Gambia;Ghana;Guinea;Ivory Coast;Côte d'Ivoire;Kenya;Lesotho;Liberia;Libya;Madagascar;Malawi;Mali;Mauritania;Mauritius;Morocco;Mozambique;Namibia;Niger;Nigeria;Rwanda;Senegal;Seychelles;Sierra Leone;Somalia;South Africa;South Sudan;Sudan;Tanzania;Togo;Tunisia;Uganda;Zambia;Zimbabwe;African Union;Sahel;Khartoum;Kinshasa;Nairobi;Cairo",
    "Asia": "Afghanistan;Bangladesh;Bhutan;Brunei;Cambodia;China;Chinese;Hong Kong;India;Indian;Indonesia;Japan;Japanese;Kazakhstan;Kyrgyzstan;Laos;Malaysia;Maldives;Mongolia;Myanmar;Nepal;North Korea;Pakistan;Philippines;Singapore;South Korea;Sri Lanka;Taiwan;Tajikistan;Thailand;Timor-Leste;Turkmenistan;Uzbekistan;Vietnam;Beijing;Seoul;Tokyo;Kabul;Dhaka;Islamabad;Manila;ASEAN",
    "Europe": "Albania;Andorra;Armenia;Austria;Azerbaijan;Belarus;Belgium;Bosnia;Bulgaria;Croatia;Cyprus;Czech;Denmark;Estonia;Finland;France;French;Georgia;Germany;German;Greece;Hungary;Iceland;Ireland;Italy;Italian;Kosovo;Latvia;Liechtenstein;Lithuania;Luxembourg;Malta;Moldova;Monaco;Montenegro;Netherlands;North Macedonia;Norway;Poland;Portugal;Romania;Russia;Russian;San Marino;Serbia;Slovakia;Slovenia;Spain;Spanish;Sweden;Switzerland;Swiss;Turkey;Türkiye;Ukraine;Ukrainian;United Kingdom;Britain;British;England;Scotland;Wales;Vatican;European Union;NATO;London;Paris;Berlin;Kyiv;Moscow",
    "Middle East": "Bahrain;Iran;Iranian;Iraq;Israel;Israeli;Jordan;Kuwait;Lebanon;Lebanese;Oman;Palestine;Palestinian;Qatar;Saudi;Syria;Syrian;United Arab Emirates;Yemen;Yemeni;Gaza;West Bank;Hezbollah;Hamas;Houthi;Tehran;Beirut;Jerusalem;Hormuz",
    "North America": "United States;U.S.;American;Canada;Canadian;Mexico;Mexican;Greenland;Bahamas;Belize;Costa Rica;Cuba;Dominica;Dominican Republic;El Salvador;Grenada;Guatemala;Haiti;Honduras;Jamaica;Nicaragua;Panama;Puerto Rico;Saint Kitts;Saint Lucia;Saint Vincent;Trinidad;Antigua;Barbados;Washington;Trump;New York;California;Caribbean",
    "South America": "Argentina;Bolivia;Brazil;Brazilian;Chile;Colombia;Ecuador;Guyana;Paraguay;Peru;Suriname;Uruguay;Venezuela;Venezuelan;Maduro;Caracas;Buenos Aires;Lima;Bogotá",
    "Oceania": "Australia;Australian;New Zealand;Fiji;Kiribati;Marshall Islands;Micronesia;Nauru;Palau;Papua New Guinea;Samoa;Solomon Islands;Tonga;Tuvalu;Vanuatu;Sydney;Melbourne;Auckland",
}
PATTERNS = {k: re.compile(r"(?<!\w)(?:" + "|".join(re.escape(x) for x in v.split(";")) + r")(?!\w)", re.I) for k, v in REGION_WORDS.items()}
TOPICS = {
    "Armed attacks and conflicts": "Conflict & security",
    "Business and econony": "Economy & business",
    "Science and Technology": "Science & technology",
    "Armed conflicts and attacks": "Conflict & security",
    "Politics and elections": "Politics & rights",
    "International relations": "Diplomacy",
    "Disasters and accidents": "Disasters & climate",
    "Business and economy": "Economy & business",
    "Science and technology": "Science & technology",
    "Health and environment": "Health & environment",
    "Law and crime": "Law & society",
    "Arts and culture": "Culture & life",
    "Sports": "Sport",
}


def clean(s):
    return re.sub(r"\s+", " ", s).strip()


def parse_month(html, month, cutoff):
    root = Document(html).root
    permalink = next(root.all(lambda x: x.attrs.get("id") == "t-permalink"), None)
    revision = next(permalink.all(lambda x: x.tag == "a"), None) if permalink else None
    origin = f"https://en.wikipedia.org/wiki/Portal:Current_events/{calendar.month_name[month]}_2026"
    revision_url = urljoin(origin, revision.attrs["href"]) if revision else origin
    result = []
    for day in root.all(lambda x: x.has("vevent")):
        stamp = next(day.all(lambda x: x.has("dtstart")), None)
        if not stamp:
            continue
        day_date = clean(stamp.text())
        if not re.fullmatch(r"2026-\d{2}-\d{2}", day_date) or day_date > cutoff:
            continue
        content = next(day.all(lambda x: x.has("current-events-content")), None)
        if not content:
            continue
        category = "Other"
        for section in content.children:
            if not isinstance(section, Element):
                continue
            if section.tag == "p" or section.has("current-events-content-heading"):
                category = clean(section.text())
                continue
            if section.tag != "ul":
                continue
            for li in section.all(lambda x: x.tag == "li"):
                sources = []
                for a in li.all(lambda x: x.tag == "a" and x.has("external"), skip_lists=True):
                    href = a.attrs.get("href", "")
                    href = urljoin(origin, href)
                    if urlparse(href).scheme not in ("https", "http"):
                        continue
                    publisher = clean(a.text()).strip("()[] ") or urlparse(href).netloc
                    if href not in [s["url"] for s in sources]:
                        sources.append({"name": publisher, "url": href})
                summary = clean(li.text(skip_lists=True, skip_sources=True))
                if not sources or len(summary) < 35:
                    continue
                context = []
                parent = li.parent
                while parent and parent is not content:
                    if parent.tag == "li":
                        label = clean(parent.text(skip_lists=True, skip_sources=True)).strip(", ")
                        if label:
                            context.insert(0, label)
                    parent = parent.parent
                searchable = " ".join([summary] + context)
                linked_titles = " ".join(a.attrs.get("title", "") for a in li.all(lambda x: x.tag == "a", skip_lists=True))
                regions = [k for k, pattern in PATTERNS.items() if pattern.search(searchable + " " + linked_titles)] or ["Global / unclear"]
                first = summary if len(summary) <= 150 else summary[:147].rsplit(" ", 1)[0] + "…"
                result.append({
                    "id": hashlib.sha256((day_date + summary).encode()).hexdigest()[:14],
                    "date": day_date, "topic": TOPICS.get(category, category),
                    "category": category, "regions": regions, "context": context,
                    "headline": first, "summary": summary, "sources": sources,
                    "archive": f"{origin}#2026_{calendar.month_name[month]}_{int(day_date[-2:])}",
                })
    return result, {"month": month, "url": origin, "revision": revision_url, "entries": len(result)}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--through", default="2026-12-21", help="Inclusive cutoff (2026 ISO date)")
    args = p.parse_args()
    cutoff = date.fromisoformat(args.through)
    if cutoff.year != 2026 or cutoff > date.today():
        p.error("The cutoff must be a non-future date in 2026")
    stories, pages = [], []
    for month in range(1, cutoff.month + 1):
        url = f"https://en.wikipedia.org/wiki/Portal:Current_events/{calendar.month_name[month]}_2026"
        req = Request(url, headers={"User-Agent": "WorldNewsWrapped/1.0 (educational static archive; github.com/farooqashar/ai-portfolio)"})
        with urlopen(req, timeout=60) as response:
            rows, info = parse_month(response.read().decode("utf-8"), month, args.through)
        if not rows:
            raise RuntimeError(f"No sourced entries found for {url}; refusing to overwrite snapshot")
        stories.extend(rows)
        pages.append(info)
        print(calendar.month_name[month], len(rows))
        time.sleep(0.2)
    stories = list({s["id"]: s for s in stories}.values())
    stories.sort(key=lambda s: (s["date"], s["id"]))
    payload = {"year": 2026, "through": args.through, "generatedAt": datetime.now(timezone.utc).isoformat(),
               "license": "CC BY-SA 4.0", "licenseUrl": "https://creativecommons.org/licenses/by-sa/4.0/",
               "attribution": "Adapted from Wikipedia's Current events portal by its contributors. Topic labels, region tags and shortened headlines are adaptations. Original reporting belongs to its publishers.",
               "pages": pages, "stories": stories}
    Path(__file__).with_name("news.json").write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n")
    print(f"Saved {len(stories):,} sourced entries")


if __name__ == "__main__":
    main()
