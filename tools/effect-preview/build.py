"""Standalone VFX catalog; reuses the renderer and the exact shipping recipes, not the game."""
from pathlib import Path
import sys

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from src import build as pack

if __name__ == '__main__':
    files = pack.source_paths(('engine/core/math.js', 'engine/presentation/graphics.js',
        'engine/presentation/post.js', 'engine/core/registry.js', 'engine/presentation/effects.js',
        'engine/presentation/board-view.js','engine/presentation/rigs.js','engine/presentation/item-models.js')) + pack.content_sources(('effects',)) + [HERE / 'samples.js', HERE / 'studio.js', HERE / 'main.js']
    dest = HERE / 'index.html'
    dest.write_text(pack.single_page((HERE / 'shell.html').read_text(encoding='utf8'), pack.bundle(files)), encoding='utf8')
    print('built effect preview ->', dest)
