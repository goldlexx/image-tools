"""Offline cross-host SEO release gate. Run after qa:release-tools -- builds, from repo root."""
import json
import subprocess
from collections import defaultdict
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from urllib.robotparser import RobotFileParser
from xml.etree import ElementTree as ET

HOSTS = dict(portal='tools', documents='docs', audio='audio', photo='photo', video='video')
FORMATS = json.loads(subprocess.check_output([
    'node', '--input-type=module', '-e',
    "import {formats} from './src/format-links.ts';console.log(JSON.stringify(formats))"
], text=True))


class Page(HTMLParser):
    def __init__(self, path):
        super().__init__()
        self.values = defaultdict(list)
        self.capture = None
        self.feed(path.read_text(encoding='utf-8'))
        self.close()

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'html':
            self.values['lang'].append(a.get('lang'))
        if tag == 'meta':
            self.values[a.get('name', '').lower()].append(a.get('content', ''))
        if tag == 'link':
            rel = a.get('rel', '').lower().split()
            if 'canonical' in rel:
                self.values['canonical'].append(a.get('href'))
            if 'alternate' in rel and 'hreflang' in a:
                self.values['alt:' + a['hreflang']].append(a.get('href'))
        if tag == 'a' and 'btn--primary' in a.get('class', '').split():
            self.values['cta'].append(a.get('href'))
        if tag in ('title','h1') or (tag == 'script' and a.get('type') == 'application/ld+json'):
            self.capture = tag
            self.values[tag].append('')

    def handle_data(self, value):
        if self.capture:
            self.values[self.capture][-1] += value

    def handle_endtag(self, tag):
        if self.capture == tag:
            self.capture = None


def require(condition, msg):
    if not condition:
        raise ValueError(msg)


total = landings = 0
for direction, sub in HOSTS.items():
    root = Path('dist-' + direction)
    origin = f'https://{sub}.goldlexx.ru'
    xml = ET.parse(root / 'sitemap.xml')
    urls = [e.text for e in xml.findall('{*}url/{*}loc')]
    require(urls and len(set(urls)) == len(urls), f'{direction}: empty sitemap or duplicate URLs')
    bot = RobotFileParser()
    bot.parse((root / 'robots.txt').read_text().splitlines())
    require(bot.site_maps() == [origin + '/sitemap.xml'], f'{direction}: robots sitemap')
    live = set()
    seen = {}
    formats = {slug:route for route, slugs in FORMATS.get(direction, {}).items() for slug in slugs}
    found_formats = set()
    for path in root.rglob('index.html'):
        url = origin + '/' + path.parent.relative_to(root).as_posix().strip('.')
        url = url.rstrip('/') + '/'
        values = Page(path).values
        noindex = any(t.strip().lower() in ('noindex', 'none') for v in values['robots'] for t in v.split(','))
        if noindex:
            require(url not in urls, f'{url}: noindex in sitemap')
            continue
        require(url in urls and bot.can_fetch('*',url), f'{url}: not listed or crawl blocked')
        live.add(url)
        link = urlsplit(url).path
        lang = 'en' if link.startswith('/en/') else 'ru'
        ru = link[3:] if lang == 'en' else link
        en = '/en' + ru
        for key, expected in [('lang',lang),('canonical',url),('alt:ru',origin+ru),
                              ('alt:en',origin+en),('alt:x-default',origin+ru)]:
            require(values[key] == [expected], f'{url}: {key} {values[key]} expected {expected}')
        for sibling in (origin+ru, origin+en):
            require(sibling in urls, f'{url}: missing reciprocal language page {sibling}')
        for key in ('title','description','h1'):
            val = values[key]
            require(len(val)==1 and val[0].strip(), f'{url}: missing/duplicate {key}')
            if key != 'h1':
                identity = key, ' '.join(val[0].casefold().split())
                require(identity not in seen, f'{url}: duplicate {key} of {seen.get(identity)}')
                seen[identity] = url
        for script in values['script']:
            try:
                json.loads(script)
            except ValueError as exc:
                raise ValueError(f'{url}: invalid JSON-LD') from exc
        slug = ru.strip('/')
        if slug in formats:
            target = formats[slug]
            output = slug.split('-to-')[1]
            page_url = origin + ('/en/' if lang=='en' else '/') + target + '/'
            expected = page_url + ('' if output=='pdf' else '#output-'+output)
            require(page_url in urls and [urljoin(url,h) for h in values['cta'] if h] == [expected],
                    f'{url}: incorrect tool CTA/language/output')
            found_formats.add((lang,slug))
    require(found_formats == {(lang,k) for k in formats for lang in ('ru','en')},
            f'{origin}: missing format landing')
    require(live == set(urls), f'{origin}: sitemap without indexable file: {set(urls)-live}')
    total += len(live)
    landings += len(found_formats)
    print(f'{origin}: {len(live)} indexable URLs, {len(found_formats)} bilingual format routes')
print(f'PASS: {total} indexable URLs; {landings} format routes on {len(HOSTS)} hosts')
