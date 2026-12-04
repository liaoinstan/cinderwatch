#!/usr/bin/env python3
import base64
import glob
import os
import sys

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


def game(extra_sources=()):
    src_root = os.path.join(ROOT, 'src')
    engine_files = sorted(glob.glob(os.path.join(src_root, 'engine', '*.js')))
    boot_file = os.path.join(src_root, 'engine', '90-main.js')
    ordered = [p for p in engine_files if os.path.normcase(p) != os.path.normcase(boot_file)]
    for group in (
        ('kits',),
        ('content', 'props'),
        ('content', 'biomes'),
        ('content', 'soldiers'),
        ('content', 'towers'),
        ('content', 'monsters'),
        ('stages',),
    ):
        ordered.extend(sorted(glob.glob(os.path.join(src_root, *group, '*.js'))))
    ordered.extend(extra_sources)  # Optional fixtures for a separate benchmark build.
    if os.path.exists(boot_file):
        ordered.append(boot_file)
    return bundle(ordered)


def bundle(sources, after_source=None):
    parts = []
    for p in sources:
        with open(p, encoding='utf-8') as f:
            parts.append(f.read())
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


def main():
    shell = open(os.path.join(ROOT, 'src', 'shell.html'), encoding='utf-8').read()
    html = single_page(shell, game())
    outs = [os.path.join(ROOT, 'index.html')] + [a for a in sys.argv[1:] if not a.startswith('--')]
    for out in outs:
        with open(out, 'w', encoding='utf-8') as f:
            f.write(html)
    print('built %d bytes -> %s' % (len(html), ', '.join(outs)))


if __name__ == '__main__':
    main()
