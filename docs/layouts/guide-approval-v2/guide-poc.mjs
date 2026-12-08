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
    const title = $('#explorerStateTitle');
    const copy = $('#explorerStateCopy');
    const selection = $('#explorerSelection');
    const selectionCopy = $('#explorerSelectionCopy');
    const sequence = data.chemistry.sequence.join(' · ');
    const setSource = (source) => {
      $$('[data-explorer-source]').forEach((button) => button.classList.toggle('active', button.dataset.explorerSource === source));
      if (source === 'sequence') {
        image.src = 'assets/molecule-map.svg'; image.alt = 'Mapa 2D da sequência publicada do DSIP';
        title.textContent = 'Sequência publicada'; copy.textContent = `${data.chemistry.sequence.length} resíduos disponíveis no snapshot: ${sequence}.`;
      } else if (source === '3d') {
        image.src = 'assets/dsip-pubchem-2d.png'; image.alt = 'Fallback 2D da estrutura publicada do DSIP';
        title.textContent = '3D ainda não publicado'; copy.textContent = 'Sem coordenadas 3D no contrato atual. O fallback 2D permanece disponível.';
      } else {
        image.src = 'assets/dsip-pubchem-2d.png'; image.alt = 'Estrutura 2D publicada do DSIP';
        title.textContent = 'Estrutura 2D publicada'; copy.textContent = 'A estrutura 2D vem do registro público associado ao snapshot. Nenhuma coordenada 3D foi inventada.';
      }
      status(`Fonte da estrutura: ${source === '2d' ? '2D publicada' : source === 'sequence' ? 'sequência' : '3D indisponível'}.`);
    };
    $$('[data-explorer-source]').forEach((button) => button.addEventListener('click', () => setSource(button.dataset.explorerSource)));
    $$('[data-explorer-mode],[data-explorer-layer]').forEach((button) => button.addEventListener('click', () => {
      const group = button.dataset.explorerMode ? '[data-explorer-mode]' : '[data-explorer-layer]';
      $$(group).forEach((item) => item.classList.remove('active')); button.classList.add('active');
      status(`${button.textContent.trim()} selecionado.`);
    }));
    $$('[data-explorer-toggle]').forEach((button) => button.addEventListener('click', () => {
      button.classList.toggle('active'); status(`${button.textContent.trim()} ${button.classList.contains('active') ? 'ativado' : 'desativado'}.`);
    }));
    $('[data-explorer-action="center"]')?.addEventListener('click', () => { image.style.transform = ''; status('Estrutura centralizada.'); });
    $('[data-explorer-action="fullscreen"]')?.addEventListener('click', () => canvas.requestFullscreen?.());
    image.addEventListener('click', () => { selection.textContent = 'Estrutura 2D selecionada'; selectionCopy.textContent = 'A seleção de átomo e ligação entra quando o viewer Three.js receber coordenadas publicadas.'; });
    $('[data-explorer-clear]')?.addEventListener('click', () => { selection.textContent = 'Nenhum ponto selecionado'; selectionCopy.textContent = 'Selecione um átomo, ligação ou resíduo para ver os dados publicados.'; });
    $$('[data-explorer-copy]').forEach((button) => button.addEventListener('click', async () => {
      const value = button.dataset.explorerCopy === 'formula' ? data.chemistry.formula : sequence;
      try { if (!navigator.clipboard) throw new Error('clipboard'); await navigator.clipboard.writeText(value || ''); status(`${button.textContent.trim()} copiada.`); } catch { status(`Copie manualmente: ${value}`); }
    }));
    setSource('2d');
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
