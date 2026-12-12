#!/usr/bin/env python3
import base64
import glob
import hashlib
import json
import os
import sys
from pathlib import Path

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def font_css():
    font_path = os.path.join(ROOT, 'fonts', 'fusion-pixel-12px-proportional-zh_hans.woff2')
    if not os.path.exists(font_path):
        return ''
    b64 = base64.b64encode(open(font_path, 'rb').read()).decode('ascii')
    return (
        "@font-face{font-family:'CinderPixel';"
        "src:url('data:font/woff2;base64,%s') format('woff2'),"
        "url('fonts/fusion-pixel-12px-proportional-zh_hans.woff2') format('woff2');"
        "font-weight:normal;font-style:normal;font-display:block}" % b64
    )


def three_classic():
    src = open(os.path.join(ROOT, 'vendor', 'three.module.min.js'), encoding='utf-8').read()
    i = src.rfind('export{')
    j = src.rfind('}')
    body, names = src[:i], src[i + 7:j]
    pairs = []
    for item in names.split(','):
        item = item.strip()
        if not item:
            continue
        if ' as ' in item:
            local, public = item.split(' as ')
            pairs.append('%s:%s' % (public.strip(), local.strip()))
        else:
            pairs.append('%s:%s' % (item, item))
    out = 'var THREE=(function(){' + body + '\nreturn {' + ','.join(pairs) + '};})();'
    assert '</script' not in out
    return out


# Shared with the offline map/model preview. Keep explicit order where scripts
# have top-level dependencies; the HTML pages need no JS module loader.
SHARED_SOURCES = (
    'engine/core/math.js',
    'engine/presentation/graphics.js', 'engine/presentation/post.js',
    'engine/combat/stats.js', 'engine/core/registry.js',
    'engine/world/biomes.js', 'engine/world/layout.js', 'engine/world/terrain.js',
    'engine/presentation/effects.js', 'engine/presentation/weather.js',
    'engine/presentation/board-view.js', 'engine/presentation/tower-blueprint.js',
)
# Definition-time helpers shared by the game and the model catalog.
DEFINITION_SOURCES = ('engine/presentation/rigs.js', 'engine/presentation/rigid-motion.js', 'engine/presentation/humanoid-procedural.js', 'engine/presentation/item-models.js',
                      'game/traits/monster-traits.js', 'game/traits/hero-traits.js')
BATTLE_SOURCES = (
    'engine/presentation/context-recovery.js', 'game/ui/i18n.js', 'game/rules/state.js', 'engine/world/navigation.js',
    'engine/combat/casting.js', 'engine/combat/spatial-index.js', 'engine/combat/towers.js', 'engine/combat/projectiles.js', 'engine/combat/units.js',
    'game/rules/campaign.js', 'game/rules/battle.js', 'game/rules/battle-diagnostics.js',
    'game/rules/allies.js', 'game/behaviors/ally-aura.js', 'game/behaviors/garrison.js', 'game/behaviors/road-pursuit.js', 'game/behaviors/unit-step.js',
    'game/behaviors/chain-lightning.js', 'game/behaviors/hero.js', 'game/behaviors/summon-retinue.js', 'game/behaviors/retinue-spawn.js', 'game/behaviors/ally-combat.js', 'game/behaviors/gate-support.js', 'game/rules/director.js',
    'engine/presentation/pixel-font.js', 'game/ui/cursors.js', 'game/ui/settings.js', 'game/ui/graphics-recovery.js', 'game/ui/hero-portrait.js', 'game/ui/hud.js', 'engine/presentation/audio.js',
    'engine/presentation/entry-fog.js', 'game/ui/main-menu.js', 'game/rules/party.js', 'game/rules/progression.js', 'game/ui/party-panel.js',
    'game/showcase/road-cast.js', 'game/showcase/menu-scene.js',
)
CONTENT_GROUPS = ('effects', 'animations', 'props', 'biomes', 'soldiers', 'towers', 'monsters')


def source_paths(paths):
    return [os.path.join(ROOT, 'src', p) for p in paths]


def content_sources(groups=CONTENT_GROUPS):
    paths = []
    for group in groups:
        files = sorted(glob.glob(os.path.join(ROOT, 'src', 'content', group, '*.js')))
        if group == 'effects':  # Bind product hooks once, after all their parts are available.
            files.sort(key=lambda p: os.path.basename(p).startswith('prod_'))
        paths.extend(files)
    return paths


def game_sources(extra_sources=()):
    ordered = source_paths(SHARED_SOURCES + BATTLE_SOURCES + DEFINITION_SOURCES)
    ordered += content_sources(CONTENT_GROUPS + ('equipment', 'maps', 'stages', 'showcases', 'music'))
    ordered.extend(extra_sources)  # Optional fixtures for a separate benchmark build.
    ordered.extend(source_paths(('main.js',)))
    return ordered


def bundle(sources, after_source=None, ranges=None):
    parts = []
    line = 3  # IIFE header occupies two lines
    for p in sources:
        with open(p, encoding='utf-8') as f:
            text = f.read()
            parts.append(text)
            if ranges is not None:
                count = text.count("\n") + 1
                ranges.append((line, line + count - 1, os.path.relpath(p, ROOT).replace(os.sep, "/")))
                line += count
        if after_source:
            parts.append(after_source(p))
    code = "(function(){\n'use strict';\n" + '\n'.join(parts) + '\n})();'
    assert '</script' not in code
    return code


def single_page(shell, script):
    return (
        shell.replace('/*__FONT__*/', font_css())
        .replace('/*__THREE__*/', three_classic())
        .replace('/*__GAME__*/', script)
    )


def battle_page(shell, extra_sources=(), edition='game'):
    ranges = []
    script = bundle(game_sources(extra_sources), ranges=ranges)
    # Single-line replacement keeps diagnostic source spans unchanged. Neither page needs the baker.
    portraits = {p.stem: 'data:image/webp;base64,' + base64.b64encode(p.read_bytes()).decode('ascii')
                 for p in sorted((Path(ROOT) / 'src/content/portraits').glob('*.webp'))}
    script = script.replace('/*__HERO_PORTRAITS__*/{}', json.dumps(portraits, separators=(',', ':')))
    with open(os.path.join(ROOT, 'src/engine/core/diagnostics.js'), encoding='utf8') as f:
        recorder = f.read().rstrip()
    shell = shell.replace('/*__DIAGNOSTICS__*/', recorder)
    html = single_page(shell, script)
    # The actual shell (including the benchmark panel and vendor script) sets the absolute offsets.
    offset = html.count('\n', 0, html.index(script))
    spans = [(a + offset, b + offset, path) for a, b, path in ranges]
    html = html.replace('/*__CW_SPANS__*/[]', json.dumps(spans, separators=(',', ':'))).replace('__CW_EDITION__', edition)
    return html.replace('__CW_BUILD__', hashlib.sha256(html.encode('utf8')).hexdigest()[:16])


def main():
    shell = open(os.path.join(ROOT, 'src', 'shell.html'), encoding='utf-8').read()
    html = battle_page(shell)
    outs = [os.path.join(ROOT, 'index.html')] + [a for a in sys.argv[1:] if not a.startswith('--')]
    for out in outs:
        with open(out, 'w', encoding='utf-8') as f:
            f.write(html)
    print('built %d bytes -> %s' % (len(html), ', '.join(outs)))


if __name__ == '__main__':
    main()
