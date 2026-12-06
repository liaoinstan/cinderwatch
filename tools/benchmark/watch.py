"""Play the real game in an isolated local Chrome window, logging outside the game process."""
import argparse
import json
import time
from pathlib import Path
from run import browser_profile, chromium_page


def observe(client, stream):
    def write(event, detail):
        stream.write(json.dumps({'at': time.time(), 'event': event, 'detail': detail}, ensure_ascii=False) + '\n')
        stream.flush()

    last = None
    def event(method, params):
        nonlocal last
        if method == 'Runtime.bindingCalled' and params.get('name') == '__cwCheckpointSink':
            try:
                payload = json.loads(params['payload'])
                if payload.get('schema') == 1:
                    last = {k:payload.get(k) for k in ('build','session','atMs','wallMs')}
                    write('checkpoint', payload)
            except (ValueError, AttributeError): pass
        elif method in ('Inspector.targetCrashed', 'Inspector.detached'):
            write(method, {'reason':params.get('reason'), 'lastCheckpoint':last})  # Disconnect alone is not a renderer crash.
        elif method == 'Runtime.exceptionThrown':
            d = params['exceptionDetails']
            write(method, {k: d.get(k) for k in ('text', 'lineNumber', 'columnNumber')})
    client.on_event = event
    for domain in ('Inspector', 'Runtime', 'Page'): client.call(domain + '.enable')
    client.call('Runtime.addBinding', name='__cwCheckpointSink')
    return write


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('output', type=Path, help='new local JSONL file (never overwritten)')
    args = parser.parse_args()
    html = Path(__file__).resolve().parents[2] / 'index.html'
    with args.output.open('x', encoding='utf8') as stream, browser_profile() as profile, chromium_page(profile, visible=True) as client:
        write = observe(client, stream)
        write('browser.started', client.call('Browser.getVersion').get('product'))
        client.call('Page.navigate', url=html.as_uri())
        print('Recording to', args.output.resolve(), '— close the window or press Ctrl+C to finish.', flush=True)
        try:
            while True:
                time.sleep(.5)
                client.call('Browser.getVersion')  # Drain CDP events even when the game's main thread hangs.
        except KeyboardInterrupt: write('observer.stopped', None)
        except Exception as exc: write('observer.disconnected', type(exc).__name__)
