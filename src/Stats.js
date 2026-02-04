// Adapted from https://github.com/agargaro/three.ez/blob/main/src/utils/Stats.ts

export class Stats {
  dom = document.createElement('div');
  _minimal;
  mode = 0;
  renderer;
  gl;
  ext;
  query;
  queries = [];
  beginTime = null;
  endTime = null;
  fpsPanel;
  cpuPanel;
  gpuPanel;
  infoPanel;

  clickPanelCallback = (event) => {
    event.preventDefault();
    this.showPanel(++this.mode % this.dom.children.length);
  };

  get minimal() { return this._minimal; }
  set minimal(value) { this.switchMinimal(value); }

  constructor(renderer) {
    this.renderer = renderer;

    this.fpsPanel = this.addPanel(new GraphPanel('FPS', '#0ff', '#002', 1000, false));
    this.cpuPanel = this.addPanel(new GraphPanel('ms CPU', '#0f0', '#020', 100, true));

    if (renderer) {
      this.gl = renderer.getContext();
      this.ext = this.gl?.getExtension('EXT_disjoint_timer_query_webgl2');
      if (this.ext) {
        this.gpuPanel = this.addPanel(new GraphPanel('ms GPU', '#ff0', '#220', 100, true));
      }
    }

    this.infoPanel = this.addPanel(new TextPanel('INFO', ['Calls', 'Triangles'], '#fff', '#022', 100));

    this.dom.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.switchMinimal(!this._minimal);
    }, false);

    this.switchMinimal(false);
  }

  switchMinimal(value) {
    this._minimal = value;

    if (!value) {
      this.dom.removeEventListener('click', this.clickPanelCallback);
      this.showAllPanels();
      this.dom.style.cssText = 'position:fixed; top:0; left:0; opacity:0.8; z-index:10000; display:flex;';
      return;
    }

    this.dom.addEventListener('click', this.clickPanelCallback, false);
    this.dom.style.cssText = 'position:fixed; top:0; left:0; opacity:0.8; z-index:10000; cursor:pointer;';

    this.showPanel(0);
  }

  addPanel(panel) {
    this.dom.appendChild(panel.dom);
    return panel;
  }

  showPanel(id) {
    this.mode = id;

    for (let i = 0; i < this.dom.children.length; i++) {
      this.dom.children[i].style.display = i === id ? 'block' : 'none';
    }
  }

  showAllPanels() {
    for (const element of this.dom.children) {
      element.style.display = 'block';
    }
  }

  begin() {
    this.beginTime = performance.now();
  }

  beginQuery() {
    if (!this.gpuPanel) return;

    this.query = this.gl.createQuery();
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, this.query);
  }

  end() {
    this.endTime = performance.now();
  }

  endQuery() {
    if (!this.gpuPanel) return;

    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.queries.push(this.query);
    this.query = null;
  }

  getQueriesTime() {
    const gl = this.gl;
    const ext = this.ext;
    let time = 0;

    for (let i = this.queries.length - 1; i >= 0; i--) {
      const query = this.queries[i];
      const available = gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE);
      const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT);

      if (available && !disjoint) {
        const elapsed = gl.getQueryParameter(query, gl.QUERY_RESULT);
        const duration = elapsed * 1e-6;
        time += duration;
        gl.deleteQuery(query);
        this.queries.splice(i, 1);
      }
    }

    return time;
  }

  update() {
    const time = this.endTime;
    this.cpuPanel.update(time, time - this.beginTime, 33, 2);
    this.fpsPanel.update(time, 1, 144, 0);
    this.gpuPanel?.update(time, this.getQueriesTime(), 33, 2);
    this.infoPanel?.update(time, [this.renderer.info.render.calls, this.renderer.info.render.triangles, this.renderer.info.render.points, this.renderer.info.render.lines]);
  }
}

export class GraphPanel {
  dom;
  context;
  prevTime = null;
  sum = 0;
  count = 0;
  PR = Math.round(window.devicePixelRatio || 1);
  WIDTH = 90 * this.PR;
  HEIGHT = 48 * this.PR;
  TEXT_X = 3 * this.PR;
  TEXT_Y = 2 * this.PR;
  GRAPH_X = 3 * this.PR;
  GRAPH_Y = 15 * this.PR;
  GRAPH_WIDTH = 84 * this.PR;
  GRAPH_HEIGHT = 30 * this.PR;

  constructor(name, fg, bg, updateTime, getAverage) {
    this.name = name;
    this.fg = fg;
    this.bg = bg;
    this.updateTime = updateTime;
    this.getAverage = getAverage;

    this.dom = document.createElement('canvas');
    this.dom.width = this.WIDTH;
    this.dom.height = this.HEIGHT;
    this.dom.style.cssText = 'width:90px;height:48px';

    this.context = this.dom.getContext('2d');
    this.context.font = 'bold ' + (10 * this.PR) + 'px monospace';
    this.context.textBaseline = 'top';

    this.context.fillStyle = bg;
    this.context.fillRect(0, 0, this.WIDTH, this.HEIGHT);

    this.context.fillStyle = fg;
    this.context.fillText(name, this.TEXT_X, this.TEXT_Y + 1 * this.PR);
    this.context.fillRect(this.GRAPH_X, this.GRAPH_Y, this.GRAPH_WIDTH, this.GRAPH_HEIGHT);

    this.context.fillStyle = bg;
    this.context.globalAlpha = 0.9;
    this.context.fillRect(this.GRAPH_X, this.GRAPH_Y, this.GRAPH_WIDTH, this.GRAPH_HEIGHT);
  }

  update(time, value, maxValue, decimals) {
    if (this.prevTime === null) {
      this.prevTime = time;
      return;
    }

    this.sum += value;
    this.count++;

    if (time < this.prevTime + this.updateTime) return;

    value = this.getAverage ? this.sum / this.count : this.sum;
    this.prevTime += this.updateTime * Math.floor((time - this.prevTime) / this.updateTime);
    this.count = 0;
    this.sum = 0;

    this.context.fillStyle = this.bg;
    this.context.globalAlpha = 1;
    this.context.fillRect(0, 0, this.WIDTH, this.GRAPH_Y);
    this.context.fillStyle = this.fg;
    this.context.fillText(`${value.toFixed(decimals)} ${this.name}`, this.TEXT_X, this.TEXT_Y + 1 * this.PR);

    this.context.drawImage(this.dom, this.GRAPH_X + this.PR, this.GRAPH_Y, this.GRAPH_WIDTH - this.PR, this.GRAPH_HEIGHT, this.GRAPH_X, this.GRAPH_Y, this.GRAPH_WIDTH - this.PR, this.GRAPH_HEIGHT);
    this.context.fillRect(this.GRAPH_X + this.GRAPH_WIDTH - this.PR, this.GRAPH_Y, this.PR, this.GRAPH_HEIGHT);

    this.context.fillStyle = this.bg;
    this.context.globalAlpha = 0.9;
    this.context.fillRect(this.GRAPH_X + this.GRAPH_WIDTH - this.PR, this.GRAPH_Y, this.PR, Math.round((1 - (value / maxValue)) * this.GRAPH_HEIGHT));
  }
}

export class TextPanel {
  dom;
  context;
  prevTime = null;
  sumTriangles = 0;
  sumCalls = 0;
  count = 0;
  PR = Math.round(window.devicePixelRatio || 1);
  WIDTH = 126 * this.PR;
  HEIGHT = 48 * this.PR;
  TEXT_X = 3 * this.PR;
  TEXT_Y = 2 * this.PR;
  GRAPH_X = 3 * this.PR;
  GRAPH_Y = 15 * this.PR;
  GRAPH_WIDTH = this.WIDTH - 6 * this.PR;
  GRAPH_HEIGHT = 30 * this.PR;
  PADDING_V = 4.3 * this.PR;
  PADDING_H = 1 * this.PR;
  TEXT_SPACE = 14 * this.PR;
  COLUMN_SPACE = this.GRAPH_WIDTH / 2;

  constructor(name, properties, fg, bg, updateTime) {
    this.name = name;
    this.properties = properties;
    this.fg = fg;
    this.bg = bg;
    this.updateTime = updateTime;

    this.dom = document.createElement('canvas');
    this.dom.width = this.WIDTH;
    this.dom.height = this.HEIGHT;
    this.dom.style.cssText = `width:${this.WIDTH / this.PR}px;height:${this.HEIGHT / this.PR}px`;

    this.context = this.dom.getContext('2d');
    this.context.font = 'bold ' + (10 * this.PR) + 'px monospace';
    this.context.textBaseline = 'top';

    this.context.fillStyle = bg;
    this.context.fillRect(0, 0, this.WIDTH, this.HEIGHT);

    this.context.fillStyle = fg;
    this.context.fillText(this.name, this.TEXT_X, this.TEXT_Y + 1 * this.PR);
    this.context.fillRect(this.GRAPH_X, this.GRAPH_Y, this.GRAPH_WIDTH, this.GRAPH_HEIGHT);

    this.context.fillStyle = bg;
    this.context.globalAlpha = 0.9;
    this.context.fillRect(this.GRAPH_X, this.GRAPH_Y, this.GRAPH_WIDTH, this.GRAPH_HEIGHT);
  }

  update(time, [calls, triangles, points, lines]) {
    if (this.prevTime === null) {
      this.prevTime = time;
      return;
    }

    this.sumTriangles += triangles;
    this.sumCalls += calls;
    this.count++;

    if (time < this.prevTime + this.updateTime) return;

    calls = Math.round(this.sumCalls / this.count);
    triangles = Math.round(this.sumTriangles / this.count);

    this.prevTime += this.updateTime * Math.floor((time - this.prevTime) / this.updateTime);
    this.count = 0;
    this.sumCalls = 0;
    this.sumTriangles = 0;

    const stringOut = [
      `Calls ${this._formatNumber(calls)}`,
      `Tris ${this._formatNumber(triangles)}`,
      `Lines ${this._formatNumber(lines)}`,
      `Points ${this._formatNumber(points)}`
    ];

    let maxRowLength = 0;
    for (let i = 0; i < stringOut.length / 2; i++) {
      maxRowLength = Math.max((stringOut[i].length + stringOut[i + 2].length) * 8, maxRowLength);
    }
    this.context.clearRect(0, 0, this.WIDTH, this.HEIGHT);
    this.WIDTH = maxRowLength * this.PR;
    this.GRAPH_WIDTH = this.WIDTH - 6 * this.PR;
    this.COLUMN_SPACE = this.GRAPH_WIDTH / 2;

    this.dom.width = this.WIDTH;
    this.dom.height = this.HEIGHT;
    this.dom.style.cssText = `width:${this.WIDTH / this.PR}px;height:${this.HEIGHT / this.PR}px`;

    this.context.font = 'bold ' + 10 * this.PR + 'px monospace';
    this.context.textBaseline = 'top';

    this.context.fillStyle = this.bg;
    this.context.globalAlpha = 1;
    this.context.fillRect(0, 0, this.WIDTH, this.HEIGHT);

    this.context.fillStyle = this.fg;
    this.context.fillText(this.name, this.TEXT_X, this.TEXT_Y + 1 * this.PR);
    this.context.fillRect(this.GRAPH_X, this.GRAPH_Y, this.GRAPH_WIDTH, this.GRAPH_HEIGHT);

    this.context.fillStyle = this.bg;
    this.context.globalAlpha = 0.9;
    this.context.fillRect(this.GRAPH_X, this.GRAPH_Y, this.GRAPH_WIDTH, this.GRAPH_HEIGHT);

    this.context.fillStyle = this.fg;

    const columns = 2;
    const rows = Math.ceil(stringOut.length / columns);

    for (let i = 0; i < stringOut.length; i++) {
      const column = Math.floor(i / rows);
      const row = i % rows;
      this.context.fillText(stringOut[i], this.GRAPH_X + this.PADDING_H + this.COLUMN_SPACE * column, this.GRAPH_Y + this.TEXT_SPACE * row + this.PADDING_V);
    }

    this.context.fillStyle = this.bg;
    this.context.globalAlpha = 0.9;
    this.context.fillRect(this.GRAPH_X + this.GRAPH_WIDTH - this.PR, this.GRAPH_Y, this.PR, (0 * this.GRAPH_HEIGHT));
  }

  _formatNumber(input) {
    if (input >= 1e9) {
      return (input / 1e9).toFixed(2) + 'B';
    } else if (input >= 1e6) {
      return (input / 1e6).toFixed(2) + 'M';
    } else if (input >= 1e3) {
      return (input / 1e3).toFixed(2) + 'K';
    } else {
      return input.toString();
    }
  }
}
