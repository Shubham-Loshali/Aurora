'use strict';

const updateDirector = (() => {
  const layer = byId('director');
  let lastLine = null, rail, path, nodes = [], activeWord = -1, groupSize = 1;

  function layout() {
    if (layer.hidden || !rail) return;
    const dots = nodes.map(node => [
      node.offsetLeft + node.offsetWidth / 2,
      node.offsetTop + node.querySelector('i').offsetTop + 4
    ]);
    path.setAttribute('points', dots.map(point=>point.join(',')).join(' '));
    const shift = layer.dataset.timed === 'true' && dots.length
      ? layer.clientWidth / 2 - dots[Math.max(0, activeWord)][0] : 0;
    rail.style.transform = 'translateX('+shift+'px)';
  }
  new ResizeObserver(layout).observe(layer);

  function makeRail(parts, timed, orbit) {
    rail = document.createElement('div');
    rail.className = 'director-rail';
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    path = document.createElementNS(svg.namespaceURI,'polyline');
    svg.append(path);
    rail.append(svg);
    // Unstamped lines are displayed as a single phrase, in a few readable groups.
    const groups = [];
    groupSize = timed ? 1 : Math.ceil(parts.length / 4);
    for (let i=0; i<parts.length; i+=groupSize) groups.push(parts.slice(i,i+groupSize).join(' '));
    const offsets = orbit ? [17,-14,-31,-14,17,32] : [8,-12,3,-17,12];
    nodes = groups.map((text,i)=>{
      const node = document.createElement('span');
      node.className = 'director-node';
      node.style.top = offsets[i % offsets.length]+'px';
      node.append(document.createElement('i'),document.createTextNode(text));
      rail.append(node);
      return node;
    });
    layer.append(rail);
  }

  return function() {
    const orbit = sceneStyle.value === 'orbit';
    const line = (orbit || sceneStyle.value === 'director') && !lyricStage.hidden ? currentSceneLine() : null;
    if (!line?.text) {
      layer.hidden = true;
      lastLine = null;
      rail = null;
      return;
    }
    const changed = line !== lastLine || layer.dataset.scene !== sceneStyle.value;
    if (changed) {
      lastLine = line;
      rail = null;
      activeWord = -1;
      const timed = line.words.length > 0;
      const parts = timed ? line.words.map(word=>word.text.trim()) : line.text.trim().split(/\s+/u);
      const mode = orbit || parts.length > 5 ? 'path' : 'stack';
      layer.dataset.scene = sceneStyle.value;
      layer.dataset.mode = mode;
      layer.dataset.timed = String(timed);
      layer.replaceChildren();
      layer.hidden = false;
      if (mode === 'path') {
        if (timed && line.lead.trim()) parts[0] = line.lead.trim()+' '+parts[0];
        makeRail(parts,timed,orbit);
      } else {
        const title = document.createElement('div');
        title.className = 'director-title';
        const firstRow = document.createElement('div');
        const secondRow = document.createElement('div');
        title.append(firstRow, secondRow);
        const split = Math.ceil(parts.length / 2);
        if (timed && line.lead) firstRow.append(document.createTextNode(line.lead));
        nodes = parts.map((text,i)=>{
          const word = document.createElement('span');
          word.textContent = text;
          const row = i < split ? firstRow : secondRow;
          if (i) row.append(document.createTextNode(' '));
          row.append(word);
          return word;
        });
        layer.append(title);
      }
    }
    const nextWord = line.words.length ? shownWord : orbit ? Math.floor(sceneActiveWord(line) / groupSize) : -1;
    if (changed || activeWord !== nextWord) {
      nodes[activeWord]?.classList.remove('sung');
      activeWord = nextWord;
      nodes[activeWord]?.classList.add('sung');
      layout();
    }
  };
})();
