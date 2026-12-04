"""Build the offline previewer, not the game or any authored stages."""
from pathlib import Path
import json
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from src import build as pack


def main():
    src = Path(pack.ROOT) / 'src'
    engine = ('00-util', '10-gfx', '20-post', '25-registry', '29-biome-core',
              '30-layout', '31-terrain', '40-fx', '41-weather', '42-board-view',
              '59-tower-blueprint')
    sources = [src / 'engine' / (name + '.js') for name in engine]
    sources.append(HERE / 'model-catalog.js')
    sources.extend(sorted((src / 'kits').glob('*.js')))
    for group in ('props', 'biomes', 'soldiers', 'towers', 'monsters'):
        sources.extend(sorted((src / 'content' / group).glob('*.js')))
    sources.extend([HERE / 'stage-loader.js', HERE / 'file-browser.js', HERE / 'model-studio.js', HERE / 'main.js'])
    # Attribute actual registrations to their defining file; one file may register many IDs.
    def model_origins(p):
        registry = {'monsters': 'MON', 'soldiers': 'SOLDIER', 'towers': 'TOWER', 'props': 'PROP'}.get(p.parent.name)
        if registry:
            path = json.dumps(p.relative_to(src.parent).as_posix())
            return f'recordModelOrigins({registry}, {path});'
        return ''

    html = pack.single_page((HERE / 'shell.html').read_text(encoding='utf8'), pack.bundle(sources, model_origins))
    dest = HERE / 'index.html'
    dest.write_text(html, encoding='utf8')
    print('built map preview ->', dest)


if __name__ == '__main__':
    main()
