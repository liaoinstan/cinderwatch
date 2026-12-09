// Only handles granted by the user are stored; no directory listing or map contents are cached.
async function directoryMemory(handle) {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open('cinderwatch-map-preview', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('settings');
    req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
  });
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('settings', handle ? 'readwrite' : 'readonly');
      const store = tx.objectStore('settings');
      const req = handle ? store.put(handle, 'directory') : store.get('directory');
      tx.oncomplete = () => resolve(req.result); tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

function initPreviewFiles(openSource, report, routeDrop) {
  const $ = id => document.getElementById(id);
  const maps = $('local-maps'), menu = $('menu'), entries = $('entries'), info = $('dir-info'), change = $('change-dir');
  const input = $('file');
  let directory = null, lastFile = null, generation = 0;
  function pickerLocation() {
    const startIn = directory || lastFile;
    // Both dialogs share the UA's last-picked directory when we have no handle yet.
    return startIn ? { id:'stage-maps', startIn } : { id:'stage-maps' };
  }
  directoryMemory().then(saved => { if (!generation && saved) directory = saved; }).catch(() => {});
  function collapse() {
    ++generation; menu.hidden = true; maps.setAttribute('aria-expanded', 'false');
  }
  async function browse(replace = false) {
    const seq = ++generation;
    entries.replaceChildren(); menu.hidden = false; maps.setAttribute('aria-expanded', 'true');
    info.textContent = '正在读取地图目录…'; change.hidden = true;
    if (!window.showDirectoryPicker) {
      info.textContent = '此浏览器不支持动态读取目录，请打开单个 JS 或从文件管理器拖入。'; return;
    }
    try {
      let dir = directory;
      if (!dir || replace) {
        dir = await window.showDirectoryPicker({ ...pickerLocation(), mode:'read' });
        if (seq !== generation) return;
        directory = dir; directoryMemory(dir).catch(() => {});
      } else if (await dir.requestPermission({mode:'read'}) !== 'granted') {
        throw new Error('目录未获读取权限。可重新选择目录，或打开单个 JS。');
      }
      const names = [];
      for await (const item of dir.values()) if (item.kind === 'file' && /\.js$/i.test(item.name)) names.push(item.name);
      if (seq !== generation) return;
      info.textContent = `${dir.name} · ${names.length ? names.length + ' 张地图' : '此目录没有 JS 文件'}`;
      for (const name of names.sort((a,b) => a.localeCompare(b, 'zh-CN', {numeric:true}))) {
        const row = document.createElement('button'); row.textContent = name;
        // Look up by name again: editors can save by replacing a file rather than modifying it.
        row.onclick = () => { collapse(); maps.focus(); openSource({name, fresh:true, getFile:async () => (await dir.getFileHandle(name)).getFile()}); };
        entries.append(row);
      }
    } catch (e) {
      if (seq !== generation) return;
      if (e.name === 'AbortError') { collapse(); return; }
      info.textContent = `无法列出地图：${e.message || e}。也可以打开单个 JS。`;
    } finally { if (seq === generation) change.hidden = false; }
  }
  maps.onclick = () => menu.hidden ? browse() : collapse();
  change.onclick = () => browse(true);
  document.addEventListener('pointerdown', e => { if (!menu.hidden && !$('catalog').contains(e.target)) collapse(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { collapse(); maps.focus(); } });

  let reselectName = null;
  async function chooseFile(name = null) {
    collapse(); reselectName = name;
    if (typeof window.showOpenFilePicker !== 'function') { input.click(); return; }
    try {
      const [h] = await window.showOpenFilePicker({ ...pickerLocation(), multiple:false,
        types:[{ description:'地图 JS', accept:{ 'text/javascript':['.js'] } }] });
      lastFile = h;
      openSource({name:h.name, fresh:true, getFile:() => h.getFile()}, h.name === name);
    } catch (e) {
      if (e.name === 'SecurityError') input.click(); // Embedded/blocked picker: use ordinary file input.
      else if (e.name !== 'AbortError') report(`无法打开文件：${e.message || e}`);
    }
  }
  $('open').onclick = () => chooseFile();
  input.onchange = () => {
    const file = input.files[0]; input.value = '';
    if (file) openSource({name:file.name, getFile:() => file}, file.name === reselectName);
    reselectName = null;
  };

  // Cancel the browser's navigation even over the canvas or toolbar. During dragover
  // files[] can be empty. Take file/handle snapshots synchronously during DROP instead.
  let depth = 0;
  const clearDrag = () => { depth = 0; document.body.classList.remove('drag'); };
  for (const type of ['dragenter', 'dragover']) window.addEventListener(type, e => {
    e.preventDefault();
    const dt = e.dataTransfer;
    if (dt) dt.dropEffect = ['link','linkMove'].includes(dt.effectAllowed) ? 'link' : 'copy';
    if (type === 'dragenter') depth++;
    document.body.classList.add('drag');
  }, true);
  window.addEventListener('dragleave', () => { if (--depth <= 0) clearDrag(); }, true);
  window.addEventListener('dragend', clearDrag, true);
  window.addEventListener('blur', clearDrag);
  window.addEventListener('drop', e => {
    e.preventDefault(); clearDrag(); collapse();
    const dt = e.dataTransfer;
    if (routeDrop(dt)) return;
    const items = Array.from(dt?.items || []).filter(it => it.kind === 'file');
    const files = Array.from(dt?.files || []);
    if (Math.max(items.length, files.length) > 1) { report('请一次只拖入一张地图（一个 .js 文件）。'); return; }
    const item = items[0], file = files[0] || item?.getAsFile?.();
    let entry = null, live = null;
    try { entry = item?.webkitGetAsEntry?.(); } catch (_) { /* Fall back to File. */ }
    if (entry?.isDirectory) { report('拖入的是文件夹。请用「本地目录」浏览目录，或拖入其中的 .js 文件。'); return; }
    // A handle must be requested in the drop event, before yielding to another task.
    try { live = item?.getAsFileSystemHandle?.().catch(() => null); } catch (_) { /* Optional. */ }
    if (!file && !entry?.isFile && !live) {
      report('没有收到可读文件。若从 IDE 拖入的是标签或路径，请从系统文件管理器拖入 .js，或点「打开单个 JS」。'); return;
    }
    let handle = null, firstFile = file;
    const source = { name:file?.name || entry?.name, fresh:!!entry?.isFile, async getFile() {
      // Don't wait for an optional permission prompt before using an already-granted File.
      if (firstFile) { const first = firstFile; firstFile = null; return first; }
      if (handle) return handle.getFile();
      if (entry?.isFile) return new Promise((ok, no) => entry.file(ok, no));
      const h = await live;
      if (h?.kind === 'file') return h.getFile();
      throw new Error('未收到可读的地图文件，请从文件管理器重新拖入一个 .js 文件。');
    } };
    live?.then(h => { if (h?.kind === 'file') { handle = h; lastFile = h; source.fresh = true; } });
    openSource(source);
  }, true);
  return chooseFile;
}
