"""Build the standalone map/model/effect preview with bundled map definitions (no battle stages)."""
from pathlib import Path
import json
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from src import build as pack


def main():
    src = Path(pack.ROOT) / 'src'
    sources = list(map(Path, pack.source_paths(pack.SHARED_SOURCES)))
    sources.append(HERE / 'model-catalog.js')
    sources.extend(map(Path, pack.source_paths(pack.DEFINITION_SOURCES)))
    sources.extend(map(Path, pack.content_sources(pack.CONTENT_GROUPS + ('maps',))))
    sources.extend([HERE / 'stage-loader.js', HERE / 'file-browser.js', HERE / 'quaternius-foot.js', src / 'content/animations/audition/quaternius.js',
                    HERE / 'motion-audition.js', HERE / 'model-studio.js', HERE.parent / 'effect-preview/samples.js', HERE.parent / 'effect-preview/studio.js', HERE / 'main.js'])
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
