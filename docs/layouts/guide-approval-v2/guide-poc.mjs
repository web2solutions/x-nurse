(() => {
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const number = (value) => Number(String(value).replace(',', '.'));
  const format = (value, digits = 2) => Number(value).toFixed(digits).replace('.', ',');
  const status = (message) => {
    let node = $('#pocActionStatus');
    if (!node) {
      node = document.createElement('p');
      node.id = 'pocActionStatus';
      node.setAttribute('role', 'status');
      node.setAttribute('aria-live', 'polite');
      $('#dsip-status')?.append(node);
    }
    node.textContent = message;
  };

  const style = document.createElement('style');
  style.textContent = `
    .toast{display:none!important}.poc-inputs{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:10px 0}.poc-inputs label,.poc-dose-controls label{display:grid;gap:4px;color:var(--muted);font-size:11px}.poc-input,.poc-dose-controls input{width:100%;border:1px solid var(--line);border-radius:9px;background:#0b1220;color:var(--text);padding:9px}.poc-dose-controls{display:flex;align-items:end;gap:8px;flex-wrap:wrap;margin:10px 0}.poc-dose-controls button{border:1px solid var(--line);border-radius:9px;background:#ffffff08;color:var(--text);padding:9px 12px}.poc-dose-controls button:hover{border-color:var(--blue)}#pocActionStatus{margin:12px 0 0;color:var(--cyan);font-size:12px}.media-modal{position:fixed;inset:0;z-index:80;display:grid;place-items:center;background:#050914eF;padding:24px}.media-modal img{max-width:min(1100px,94vw);max-height:84vh;object-fit:contain;border:1px solid var(--line);border-radius:20px;background:#0b1220;box-shadow:0 30px 100px #000b}.media-modal button{position:absolute;right:24px;top:24px;border:1px solid var(--line);border-radius:999px;background:#111b30;color:var(--text);padding:10px 14px}.poc-error{color:var(--red);font-size:12px;margin-top:6px}@media(max-width:620px){.poc-inputs{grid-template-columns:1fr}.poc-dose-controls{display:grid;grid-template-columns:1fr 1fr}.poc-dose-controls label{grid-column:1/-1}}
  `;
  document.head.append(style);

  const openMedia = (src, alt) => {
    const modal = document.createElement('div');
    modal.className = 'media-modal';
    modal.innerHTML = `<button type="button" aria-label="Fechar imagem">Fechar</button><img src="${src}" alt="${alt}">`;
    const close = () => modal.remove();
    modal.querySelector('button').addEventListener('click', close);
    modal.addEventListener('click', (event) => { if (event.target === modal) close(); });
    document.addEventListener('keydown', function esc(event) { if (event.key === 'Escape') { close(); document.removeEventListener('keydown', esc); } });
    document.body.append(modal);
  };

  const setupGallery = () => {
    const image = $('#galleryImage');
    const tag = $('.gallery-tag');
    const items = {
      '01': ['assets/molecule-hero-v2.png', 'Ilustração abstrata da cadeia molecular', 'Mídia editorial · molécula'],
      '02': ['assets/molecule-map.svg', 'Mapa visual dos resíduos do DSIP', 'Mídia editorial · mapa 2D'],
      '03': ['assets/preparation-map.svg', 'Diagrama de preparo e cálculo', 'Mídia editorial · preparo'],
    };
    $$('[data-thumb]').forEach((button) => button.addEventListener('click', () => {
      const [src, alt, label] = items[button.dataset.thumb];
      image.src = src; image.alt = alt; tag.textContent = label;
      $$('[data-thumb]').forEach((item) => item.classList.toggle('active', item === button));
      status(`${label} selecionada.`);
    }));
    $('.zoom')?.addEventListener('click', () => openMedia(image.src, image.alt));
  };

  const setupReconstitution = (data) => {
    const range = $('#waterRange');
    const calc = range?.closest('.calc');
    if (!range || !calc || $('#prepDose')) return;
    const controls = document.createElement('div');
    controls.className = 'poc-inputs';
    controls.innerHTML = `<label>Frasco (mg)<input class="poc-input" id="prepVialMass" type="number" min="0" step="0.1" value="${parseFloat(data.reconstitution.vialMass)}"></label><label>Dose (mcg)<input class="poc-input" id="prepDose" type="number" min="0" step="10" value="${parseFloat(data.facts.commonDose)}"></label><label>Seringa<input class="poc-input" value="U-100" readonly></label><p class="poc-error" id="prepValidation"></p>`;
    range.before(controls);
    const render = () => {
      const vial = number($('#prepVialMass').value);
      const water = number(range.value);
      const dose = number($('#prepDose').value);
      const error = $('#prepValidation');
      if (!(vial > 0) || !(water > 0) || !(dose > 0)) {
        error.textContent = 'Informe valores maiores que zero.';
        $('#calcResult').textContent = 'Preencha frasco, diluente e dose.';
        $('#unitValue').textContent = '—';
        return;
      }
      error.textContent = '';
      const concentration = vial / water;
      const volume = (dose / 1000) / concentration;
      const units = volume * 100;
      $('#waterValue').textContent = `${format(water, 1)} mL`;
      $('#syringeFill').style.width = `${Math.min(units, 100)}%`;
      $('#unitValue').textContent = `${format(units, 1)} U`;
      $('#calcResult').textContent = `${format(concentration, 2)} mg/mL · ${format(volume, 2)} mL · ${format(units, 1)} U-100`;
    };
    [range, $('#prepVialMass'), $('#prepDose')].forEach((input) => input.addEventListener('input', render));
    render();
  };

  const setupDose = (data) => {
    const range = $('#doseRange');
    if (!range || $('#doseInput')) return;
    const controls = document.createElement('div');
    controls.className = 'poc-dose-controls';
    controls.innerHTML = `<label>Valor informado<input id="doseInput" type="number" min="0" step="10" value="${range.value}"></label><button type="button" data-dose-step="-10">− 10</button><button type="button" data-dose-step="10">+ 10</button><button type="button" id="doseZoom10">Primeiras 10 U</button><p class="poc-error" id="doseValidation"></p>`;
    range.before(controls);
    const concentration = number(data.reconstitution.concentration.replace(' mg/mL', ''));
    let unit = 'mcg';
    let zoom10 = false;
    const render = () => {
      const mcg = number($('#doseInput').value);
      const error = $('#doseValidation');
      if (!(mcg >= 0) || !Number.isFinite(mcg)) { error.textContent = 'Informe um valor válido.'; return; }
      error.textContent = mcg === 0 ? 'Zero não gera volume.' : '';
      range.value = String(Math.min(mcg, 300));
      const volume = concentration > 0 ? (mcg / 1000) / concentration : 0;
      const units = volume * 100;
      const shown = unit === 'mg' ? `${format(mcg / 1000, 3)} mg` : `${format(mcg, 0)} mcg`;
      $('#doseValue').textContent = shown;
      $('#doseTableIn').textContent = shown;
      $('#doseTableVol').textContent = `${format(volume, 2)} mL`;
      $('#doseUnits').textContent = `${format(units, 1)} U`;
      $('#doseFill').style.width = `${Math.min(zoom10 ? units * 10 : units / 3, 100)}%`;
      $('#doseFill').title = `${format(units, 1)} U-100`;
    };
    $('#doseInput').addEventListener('input', render);
    range.addEventListener('input', () => { $('#doseInput').value = range.value; render(); });
    $$('[data-dose-step]').forEach((button) => button.addEventListener('click', () => { $('#doseInput').value = Math.max(0, number($('#doseInput').value) + number(button.dataset.doseStep)); render(); }));
    $$('[data-dose]').forEach((button) => button.addEventListener('click', () => { $('#doseInput').value = button.dataset.dose; render(); }));
    $('[data-action="unit"]')?.addEventListener('click', () => { unit = unit === 'mcg' ? 'mg' : 'mcg'; render(); status(`Unidade: ${unit}.`); });
    $('#doseZoom10').addEventListener('click', () => { zoom10 = !zoom10; $('#doseZoom10').textContent = zoom10 ? 'Escala completa' : 'Primeiras 10 U'; render(); });
    render();
  };

  const setupCopy = (data) => {
    const copy = async (text, message) => {
      try { await navigator.clipboard.writeText(text); status(message); } catch { status(`Copie manualmente: ${text}`); }
    };
    $$('[data-action="copyLink"]').forEach((button) => button.addEventListener('click', () => copy(`${location.href.split('#')[0]}#faq`, 'Link copiado.')));
    $$('[data-action="copyMolecule"]').forEach((button) => button.addEventListener('click', () => copy(JSON.stringify(data.chemistry), 'Dados químicos copiados.')));
    $$('[data-action="reference"]').forEach((button) => button.addEventListener('click', () => status('Esta referência ainda não foi publicada para o DSIP.')));
  };

  const setupExplorer = (data) => {
    const canvas = $('#explorerCanvas');
    if (!canvas) return;
    const image = $('#explorerImage');
    const threeCanvas = $('#explorerThreeCanvas');
    const title = $('#explorerStateTitle');
    const copy = $('#explorerStateCopy');
    const selection = $('#explorerSelection');
    const selectionCopy = $('#explorerSelectionCopy');
    const fpsEl = $('#explorerFps');
    const sequence = data.chemistry.sequence.join(' · ');
    let threeState = null;
    let mode = 'select';
    let measureFirst = null;
    const parseSdf = (source) => {
      const lines = source.split(/\r?\n/);
      const counts = lines[3] || '';
      const atomCount = Number.parseInt(counts.slice(0, 3), 10);
      const bondCount = Number.parseInt(counts.slice(3, 6), 10);
      if (!Number.isFinite(atomCount) || !Number.isFinite(bondCount)) throw new Error('SDF counts');
      const atoms = lines.slice(4, 4 + atomCount).map((line, index) => ({
        index,
        x: Number(line.slice(0, 10)), y: Number(line.slice(10, 20)), z: Number(line.slice(20, 30)),
        element: line.slice(31, 34).trim() || 'C'
      }));
      const bonds = lines.slice(4 + atomCount, 4 + atomCount + bondCount).map((line) => ({
        a: Number(line.slice(0, 3)) - 1, b: Number(line.slice(3, 6)) - 1, order: Number(line.slice(6, 9)) || 1
      }));
      return { atoms, bonds };
    };
    const initThree = async () => {
      if (threeState || !threeCanvas) return threeState;
      try {
        const [THREE, controlsModule, sdfResponse] = await Promise.all([
          import('https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js'),
          import('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/controls/OrbitControls.js'),
          fetch('assets/dsip-cactus-3d.sdf', { cache: 'force-cache' })
        ]);
        if (!sdfResponse.ok) throw new Error('SDF unavailable');
        const { OrbitControls } = controlsModule;
        const model = parseSdf(await sdfResponse.text());
        const renderer = new THREE.WebGLRenderer({ canvas: threeCanvas, alpha: true, antialias: true });
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        const scene = new THREE.Scene();
        const camera = new THREE.PerspectiveCamera(34, 1, .1, 100);
        camera.position.set(0, 0, 8.8);
        scene.add(new THREE.AmbientLight(0xbfd7ff, 1.6));
        const key = new THREE.DirectionalLight(0xffffff, 2.6); key.position.set(2, 4, 5); scene.add(key);
        const rim = new THREE.PointLight(0x38bdf8, 4, 12); rim.position.set(-3, 1, 3); scene.add(rim);
        const group = new THREE.Group(); scene.add(group);
        const atoms = new THREE.Group(); const bonds = new THREE.Group(); group.add(bonds, atoms);
        const palette = { C: 0xb9c8da, O: 0xfb7185, N: 0x60a5fa, H: 0xcbd5e1 };
        const minX = Math.min(...model.atoms.map((atom) => atom.x)); const maxX = Math.max(...model.atoms.map((atom) => atom.x));
        const minY = Math.min(...model.atoms.map((atom) => atom.y)); const maxY = Math.max(...model.atoms.map((atom) => atom.y));
        const scale = 4.4 / Math.max(maxX - minX, maxY - minY, 1);
        const centerX = (minX + maxX) / 2; const centerY = (minY + maxY) / 2;
        const vectors = model.atoms.map((atom) => ({ ...atom, vector: new THREE.Vector3((atom.x - centerX) * scale, (centerY - atom.y) * scale, atom.z * scale + Math.sin(atom.index * .73) * .14) }));
        const spheres = vectors.map(({ element, vector, index }) => { const material = new THREE.MeshStandardMaterial({ color: palette[element] || palette.C, roughness: .3, metalness: .08 }); const mesh = new THREE.Mesh(new THREE.SphereGeometry(element === 'H' ? .09 : .18, 16, 12), material); mesh.position.copy(vector); mesh.userData = { element, index }; atoms.add(mesh); return mesh; });
        model.bonds.forEach(({ a, b, order }) => { const start = vectors[a]?.vector; const end = vectors[b]?.vector; if (!start || !end) return; const direction = new THREE.Vector3().subVectors(end, start); const mesh = new THREE.Mesh(new THREE.CylinderGeometry(.035 + (order > 1 ? .012 : 0), .035 + (order > 1 ? .012 : 0), direction.length(), 8), new THREE.MeshStandardMaterial({ color: 0x9cb0ca, transparent: true, opacity: .78 })); mesh.position.copy(start).add(end).multiplyScalar(.5); mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize()); bonds.add(mesh); });
        const controls = new OrbitControls(camera, threeCanvas); controls.enableDamping = true; controls.enablePan = true; controls.autoRotate = false; controls.autoRotateSpeed = 1.1;
        const raycaster = new THREE.Raycaster(); const pointer = new THREE.Vector2(); let selectedMesh = null; let frames = 0; let lastFps = performance.now();
        const resize = () => { const width = threeCanvas.clientWidth || 1; const height = threeCanvas.clientHeight || 1; renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix(); };
        const clearHighlight = () => { if (selectedMesh) { selectedMesh.material.emissive.set(0x000000); selectedMesh.material.emissiveIntensity = 0; selectedMesh = null; } };
        const selectAtom = (mesh) => {
          if (mode === 'measure') {
            if (!measureFirst) { measureFirst = mesh; selection.textContent = `${mesh.userData.element} · ponto 1`; selectionCopy.textContent = 'Selecione um segundo átomo para calcular a distância do preview.'; return; }
            const distance = measureFirst.position.distanceTo(mesh.position); selection.textContent = `${measureFirst.userData.element} → ${mesh.userData.element}`; selectionCopy.textContent = `Distância do preview: ${distance.toFixed(2)} Å. Não é uma medida experimental.`; measureFirst = null; return;
          }
          clearHighlight(); selectedMesh = mesh; mesh.material.emissive = new THREE.Color(0x4265f9); mesh.material.emissiveIntensity = .75; selection.textContent = `${mesh.userData.element} · átomo ${mesh.userData.index + 1}`; selectionCopy.textContent = 'Elemento selecionado no modelo calculado. A composição vem do SDF derivado do SMILES do snapshot.';
        };
        threeCanvas.addEventListener('pointerdown', (event) => { const rect = threeCanvas.getBoundingClientRect(); pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1; pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1; raycaster.setFromCamera(pointer, camera); const hit = raycaster.intersectObjects(spheres)[0]; if (hit) selectAtom(hit.object); });
        let animation; const frame = () => { controls.update(); renderer.render(scene, camera); frames += 1; const now = performance.now(); if (fpsEl && now - lastFps > 500) { fpsEl.textContent = `${Math.round(frames * 1000 / (now - lastFps))} FPS`; frames = 0; lastFps = now; } animation = requestAnimationFrame(frame); }; frame();
        threeState = { THREE, renderer, camera, atoms, bonds, controls, spheres, resize, clearHighlight, animation, setLayer: (layer) => { atoms.visible = layer !== 'bonds'; bonds.visible = layer !== 'atoms'; }, setHydrogen: (hidden) => spheres.forEach((mesh) => { if (mesh.userData.element === 'H') mesh.visible = !hidden; }), center: () => { controls.reset(); camera.position.set(0, 0, 8.8); controls.target.set(0, 0, 0); }, spin: (enabled) => { controls.autoRotate = enabled; } };
        resize(); return threeState;
      } catch { status('Modelo 3D calculado indisponível neste navegador; a estrutura 2D publicada continua disponível.'); return null; }
    };
    const showThree = async () => { const viewer = await initThree(); if (viewer) { image.hidden = true; threeCanvas.hidden = false; title.textContent = 'Modelo 3D calculado'; copy.textContent = 'Preview espacial derivado do SDF do snapshot. Não representa coordenadas experimentais publicadas.'; viewer.resize(); } };
    const hideThree = () => { image.hidden = false; threeCanvas.hidden = true; };
    const setSource = (source) => {
      $$('[data-explorer-source]').forEach((button) => button.classList.toggle('active', button.dataset.explorerSource === source));
      if (source === 'sequence') { hideThree(); image.src = 'assets/molecule-map.svg'; image.alt = 'Mapa 2D da sequência publicada do DSIP'; title.textContent = 'Sequência publicada'; copy.textContent = `${data.chemistry.sequence.length} resíduos disponíveis no snapshot: ${sequence}.`; }
      else if (source === '3d') { image.src = 'assets/dsip-model-3d.svg'; image.alt = 'Modelo 3D calculado do DSIP, sem coordenadas experimentais publicadas'; showThree(); title.textContent = 'Modelo 3D calculado'; copy.textContent = 'Preview espacial derivado do SDF do snapshot. Não representa coordenadas experimentais publicadas.'; }
      else { hideThree(); image.src = 'assets/dsip-pubchem-2d.png'; image.alt = 'Estrutura 2D publicada do DSIP'; title.textContent = 'Estrutura 2D publicada'; copy.textContent = 'A estrutura 2D vem do registro público associado ao snapshot. Nenhuma coordenada 3D publicada foi encontrada.'; }
      status(`Fonte da estrutura: ${source === '2d' ? '2D publicada' : source === 'sequence' ? 'sequência publicada' : 'modelo 3D calculado'}.`);
    };
    $$('[data-explorer-source]').forEach((button) => button.addEventListener('click', () => setSource(button.dataset.explorerSource)));
    $$('[data-explorer-mode],[data-explorer-layer]').forEach((button) => button.addEventListener('click', async () => { const group = button.dataset.explorerMode ? '[data-explorer-mode]' : '[data-explorer-layer]'; $$(group).forEach((item) => item.classList.remove('active')); button.classList.add('active'); if (button.dataset.explorerMode) { mode = button.dataset.explorerMode; measureFirst = null; } else { (await initThree())?.setLayer(button.dataset.explorerLayer); } status(`${button.textContent.trim()} selecionado.`); }));
    $$('[data-explorer-toggle]').forEach((button) => button.addEventListener('click', async () => { const active = button.classList.toggle('active'); if (button.dataset.explorerToggle === 'hydrogen') (await initThree())?.setHydrogen(active); if (button.dataset.explorerToggle === 'fps' && fpsEl) fpsEl.hidden = !active; status(`${button.textContent.trim()} ${active ? 'ativado' : 'desativado'}.`); }));
    $('[data-explorer-action="center"]')?.addEventListener('click', async () => { image.style.transform = ''; (await initThree())?.center(); status('Estrutura centralizada.'); });
    $('[data-explorer-action="spin"]')?.addEventListener('click', async () => { const active = image.classList.toggle('explorer-spin'); (await initThree())?.spin(active); status(active ? 'Rotação automática ativada.' : 'Rotação automática pausada.'); });
    $('[data-explorer-action="fullscreen"]')?.addEventListener('click', () => canvas.requestFullscreen?.());
    image.addEventListener('click', () => { selection.textContent = 'Estrutura 2D selecionada'; selectionCopy.textContent = 'A seleção detalhada de átomos está disponível no modelo 3D calculado.'; });
    $('[data-explorer-clear]')?.addEventListener('click', async () => { (await initThree())?.clearHighlight(); measureFirst = null; selection.textContent = 'Nenhum ponto selecionado'; selectionCopy.textContent = 'Selecione um átomo, ligação ou resíduo para ver os dados publicados.'; });
    $$('[data-explorer-copy]').forEach((button) => button.addEventListener('click', async () => { const value = button.dataset.explorerCopy === 'formula' ? data.chemistry.formula : sequence; try { if (!navigator.clipboard) throw new Error('clipboard'); await navigator.clipboard.writeText(value || ''); status(`${button.textContent.trim()} copiada.`); } catch { status(`Copie manualmente: ${value}`); } }));
    $('#explorerFormula').textContent = data.chemistry.formula;
    setSource('3d');
  };

  const setupD3 = (data) => {
    if (!window.d3 || !$('#d3Molecule')) return;
    const svg = window.d3.select('#d3Molecule');
    const width = 620; const height = 420; const sequence = data.chemistry.sequence;
    svg.selectAll('*').remove();
    svg.attr('viewBox', `0 0 ${width} ${height}`);
    const root = svg.append('g');
    const nodes = sequence.map((id, index) => ({ id: `${id}-${index + 1}`, residue: id, x: 60 + index * 62, y: 210 + (index % 2 ? -65 : 65), type: 'resíduo' }));
    const links = nodes.slice(1).map((node, index) => ({ source: nodes[index], target: node }));
    const link = root.append('g').selectAll('line').data(links).join('line').attr('stroke', '#8db7df').attr('stroke-width', 5).attr('stroke-opacity', .72);
    const node = root.append('g').selectAll('g').data(nodes).join('g').attr('tabindex', 0).attr('role', 'button').attr('aria-label', item => `${item.residue}, resíduo ${item.id.split('-')[1]}`).style('cursor', 'pointer');
    node.append('circle').attr('r', 22).attr('fill', '#4265f9').attr('fill-opacity', .85).attr('stroke', '#e7eefb').attr('stroke-width', 2);
    node.append('text').text(item => item.residue).attr('text-anchor', 'middle').attr('dy', '.35em').attr('font-size', 10).attr('fill', '#fff').attr('font-weight', 700);
    node.attr('transform', item => `translate(${item.x},${item.y})`);
    link.attr('x1', item => item.source.x).attr('y1', item => item.source.y).attr('x2', item => item.target.x).attr('y2', item => item.target.y);
    const select = (item) => { node.select('circle').attr('stroke-width', current => current === item ? 5 : 2); $('#d3Selected').innerHTML = `<b>SELEÇÃO</b><strong>${item.residue}</strong><span>Resíduo ${item.id.split('-')[1]} · sequência publicada no snapshot.</span>`; $('#d3TableBody').innerHTML = `<tr><td>${item.residue}</td><td>Resíduo</td><td>Publicado</td></tr>`; };
    node.on('click', (_, item) => select(item)).on('keydown', (event, item) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(item); } });
    const zoom = window.d3.zoom().scaleExtent([.7, 2.8]).on('zoom', event => root.attr('transform', event.transform));
    svg.call(zoom);
    $$('[data-d3-mode]').forEach(button => button.addEventListener('click', () => { const mode = button.dataset.d3Mode; if (mode === '3d') { status('3D indisponível: faltam coordenadas publicadas.'); return; } node.style('display', mode === 'bonds' ? 'none' : null); link.style('display', mode === 'atoms' ? 'none' : null); status(`Visualização: ${button.textContent}.`); }));
    $('[data-action="d3Reset"]')?.addEventListener('click', () => svg.transition().duration(250).call(zoom.transform, window.d3.zoomIdentity));
    $('[data-action="d3Zoom"]')?.addEventListener('click', () => svg.transition().duration(250).call(zoom.scaleBy, 1.35));
  };

  const load = async () => {
    try {
      const response = await fetch('data/dsip-approval-snapshot.json', { cache: 'no-store' });
      const data = await response.json();
      window.dsipSnapshot = data;
      setupGallery(); setupReconstitution(data); setupDose(data); setupCopy(data); setupExplorer(data); setupD3(data);
      status('POC DSIP carregado. Controles ativos.');
    } catch { status('Não foi possível carregar o DSIP. Tente novamente.'); }
  };
  load();
})();
