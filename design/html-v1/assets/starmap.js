(() => {
  'use strict';

  const page = document.querySelector('[data-starmap-page]');
  if (!page) return;

  const svg = document.getElementById('starmapSvg');
  const indexRoot = document.getElementById('mapIndexGroups');
  const detailRoot = document.getElementById('mapDetail');
  const filterButtons = Array.from(document.querySelectorAll('[data-map-filter]'));
  const linesToggle = document.getElementById('mapLinesToggle');
  const expandAllButton = document.getElementById('mapExpandAll');
  const visibleCountEl = document.getElementById('mapVisibleCount');
  const compactQuery = window.matchMedia('(max-width: 760px)');

  const posts = Array.isArray(window.STARRY_POSTS)
    ? window.STARRY_POSTS.filter((post) => post && post.href && post.dateISO)
    : [];

  if (!svg || !indexRoot || !detailRoot || !posts.length) return;

  const NS = 'http://www.w3.org/2000/svg';
  const CATEGORY_LABELS = { tech: '技术', daily: '日常', essay: '随笔' };
  const CATEGORY_COLORS = { tech: 'tech', daily: 'daily', essay: 'essay' };
  const VALID_CATEGORIES = new Set(Object.keys(CATEGORY_LABELS));

  const items = posts.map((post, index) => {
    const category = VALID_CATEGORIES.has(post.category) ? post.category : 'tech';
    return {
      idx: index,
      post,
      category,
      title: post.title || '未命名文章',
      dateISO: post.dateISO,
      date: post.date || post.dateISO.replace(/-/g, '.'),
      readingTime: Number(post.readingTime) || 1,
      href: post.href,
      tags: Array.isArray(post.tags) ? post.tags : [],
      summary: post.summary || '',
      month: post.dateISO.slice(0, 7),
    };
  });

  const byIndex = new Map(items.map((item) => [item.idx, item]));
  const monthGroups = [];
  items.forEach((item) => {
    let group = monthGroups.find((entry) => entry.month === item.month);
    if (!group) {
      group = { month: item.month, items: [] };
      monthGroups.push(group);
    }
    group.items.push(item);
  });
  monthGroups.sort((a, b) => a.month.localeCompare(b.month));
  monthGroups.forEach((group) => {
    group.items.sort((a, b) => a.dateISO.localeCompare(b.dateISO) || a.idx - b.idx);
  });

  const latestItem = items.reduce((latest, item) => (
    !latest || item.dateISO > latest.dateISO ? item : latest
  ), null);

  const state = {
    filter: 'all',
    lines: true,
    currentIdx: latestItem ? latestItem.idx : null,
  };

  let starEls = new Map();
  let lineEls = [];
  let labelEls = new Map();
  let glowEls = new Map();
  let monthIndexRefs = [];
  let indexLinks = [];

  const svgEl = (tag, attrs = {}) => {
    const el = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([key, value]) => {
      if (value === undefined || value === null) return;
      el.setAttribute(key, String(value));
    });
    return el;
  };

  const hashSeed = (value) => {
    let hash = 2166136261;
    for (let i = 0; i < value.length; i += 1) {
      hash ^= value.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
  };

  const mulberry32 = (seed) => () => {
    let t = seed += 0x6D2B79F5;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

  const categoryCounts = items.reduce((counts, item) => {
    counts[item.category] = (counts[item.category] || 0) + 1;
    return counts;
  }, {});
  categoryCounts.all = items.length;

  /* ------------------------------------------------------------------------
     Data marks
     ------------------------------------------------------------------------ */
  const pointsForGroup = (group, center, radius) => {
    const count = group.items.length;
    const rng = mulberry32(hashSeed(group.month));
    return group.items.map((item, index) => {
      const baseAngle = index * 2.399963229728653 + (rng() - 0.5) * 0.34;
      const baseRadius = radius * Math.sqrt((index + 0.55) / count);
      const jitter = (rng() - 0.5) * Math.min(15, radius * 0.16);
      const angle = baseAngle + (rng() - 0.5) * 0.18;
      const distance = clamp(baseRadius + jitter, 11, radius + 3);
      return {
        item,
        x: center.x + Math.cos(angle) * distance,
        y: center.y + Math.sin(angle) * distance,
      };
    });
  };

  const minimumSpanningEdges = (points) => {
    if (points.length < 2) return [];
    const inTree = points.map(() => false);
    inTree[0] = true;
    const edges = [];
    for (let step = 1; step < points.length; step += 1) {
      let best = null;
      for (let from = 0; from < points.length; from += 1) {
        if (!inTree[from]) continue;
        for (let to = 0; to < points.length; to += 1) {
          if (inTree[to]) continue;
          const dx = points[from].x - points[to].x;
          const dy = points[from].y - points[to].y;
          const dist = dx * dx + dy * dy;
          if (!best || dist < best.dist) best = { from, to, dist };
        }
      }
      if (!best) break;
      inTree[best.to] = true;
      edges.push({ from: points[best.from], to: points[best.to] });
    }
    return edges;
  };

  const layoutFor = (compact) => {
    if (compact) {
      const width = 720;
      const rowCount = Math.ceil(monthGroups.length / 2);
      const height = 90 + rowCount * 250;
      const centers = monthGroups.map((group, index) => ({
        month: group.month,
        x: index % 2 === 0 ? 180 : 520,
        y: 155 + Math.floor(index / 2) * 250,
        compact: true,
      }));
      return { compact, width, height, centers, rowCount };
    }

    const width = 1200;
    const height = 800;
    const centers = monthGroups.map((group, index) => {
      const angle = -Math.PI / 2 + (Math.PI * 2 * index) / monthGroups.length;
      return {
        month: group.month,
        x: 600 + Math.cos(angle) * 360,
        y: 400 + Math.sin(angle) * 250,
        angle,
        compact: false,
      };
    });
    return { compact, width, height, centers, rowCount: 0 };
  };

  const groupRadius = (count, compact) => {
    const radius = 32 + Math.sqrt(count) * 8.2;
    return clamp(radius, 38, compact ? 78 : 84);
  };

  const dominantCategory = (group) => {
    const counts = { tech: 0, daily: 0, essay: 0 };
    group.items.forEach((item) => { counts[item.category] += 1; });
    return Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || 'tech';
  };

  const labelGeometry = (center, radius, compact) => {
    if (compact) {
      return {
        x: center.x,
        y: center.y - radius - 30,
        anchor: 'middle',
      };
    }
    const dx = Math.cos(center.angle);
    const dy = Math.sin(center.angle);
    const distance = radius + 34;
    return {
      x: center.x + dx * distance,
      y: center.y + dy * distance,
      anchor: dx > 0.35 ? 'start' : dx < -0.35 ? 'end' : 'middle',
    };
  };

  const dateLabel = (item) => item.date || item.dateISO.replace(/-/g, '.');
  const starLabel = (item) => `${item.title}，${CATEGORY_LABELS[item.category]}，${dateLabel(item)}，约 ${item.readingTime} 分钟阅读`;

  const addGradient = (defs, id, color, strength = 0.42) => {
    const gradient = svgEl('radialGradient', { id, cx: '50%', cy: '50%', r: '50%' });
    const stops = [
      ['0%', color, strength],
      ['48%', color, strength * 0.42],
      ['100%', color, 0],
    ];
    stops.forEach(([offset, stopColor, opacity]) => {
      gradient.appendChild(svgEl('stop', {
        offset,
        'stop-color': stopColor,
        'stop-opacity': opacity,
      }));
    });
    defs.appendChild(gradient);
  };

  const sparklePath = (x, y, radius) => {
    const inner = radius * 0.22;
    return [
      `M${x} ${y - radius}`,
      `L${x + inner} ${y - inner}`,
      `L${x + radius} ${y}`,
      `L${x + inner} ${y + inner}`,
      `L${x} ${y + radius}`,
      `L${x - inner} ${y + inner}`,
      `L${x - radius} ${y}`,
      `L${x - inner} ${y - inner}`,
      'Z',
    ].join(' ');
  };

  /* ------------------------------------------------------------------------
     Map rendering
     ------------------------------------------------------------------------ */
  const renderMap = () => {
    starEls = new Map();
    lineEls = [];
    labelEls = new Map();
    glowEls = new Map();

    const compact = compactQuery.matches;
    const layout = layoutFor(compact);
    svg.replaceChildren();
    svg.setAttribute('viewBox', `0 0 ${layout.width} ${layout.height}`);
    svg.classList.toggle('is-compact', compact);

    const defs = svgEl('defs');
    addGradient(defs, 'mapNebulaTech', '#4aa3ff', 0.46);
    addGradient(defs, 'mapNebulaDaily', '#ffbf7a', 0.34);
    addGradient(defs, 'mapNebulaEssay', '#a78bfa', 0.42);
    svg.appendChild(defs);

    const backdrop = svgEl('g', { class: 'map-backdrop', 'aria-hidden': 'true' });
    svg.appendChild(backdrop);

    // faint cloud / milky-way light behind the map
    if (compact) {
      backdrop.appendChild(svgEl('ellipse', {
        cx: 360,
        cy: 545,
        rx: 310,
        ry: 440,
        fill: 'url(#mapNebulaTech)',
        opacity: '.22',
      }));
      backdrop.appendChild(svgEl('ellipse', {
        cx: 450,
        cy: 740,
        rx: 260,
        ry: 300,
        fill: 'url(#mapNebulaEssay)',
        opacity: '.18',
      }));
    } else {
      backdrop.appendChild(svgEl('ellipse', {
        cx: 600,
        cy: 400,
        rx: 455,
        ry: 295,
        fill: 'url(#mapNebulaTech)',
        opacity: '.2',
      }));
      backdrop.appendChild(svgEl('ellipse', {
        cx: 430,
        cy: 330,
        rx: 300,
        ry: 220,
        fill: 'url(#mapNebulaEssay)',
        opacity: '.15',
      }));
    }

    // deterministic background star dust
    const dustRng = mulberry32(compact ? 7331 : 20261216);
    const dustCount = compact ? 120 : 190;
    for (let index = 0; index < dustCount; index += 1) {
      const radius = 0.45 + dustRng() * 1.05;
      backdrop.appendChild(svgEl('circle', {
        cx: (dustRng() * layout.width).toFixed(1),
        cy: (dustRng() * layout.height).toFixed(1),
        r: radius.toFixed(2),
        fill: '#d9e9ff',
        opacity: (0.12 + dustRng() * 0.46).toFixed(2),
      }));
    }

    // a few soft four-point sparkles
    const sparkleRng = mulberry32(compact ? 812 : 1225);
    for (let index = 0; index < (compact ? 4 : 7); index += 1) {
      const x = 34 + sparkleRng() * (layout.width - 68);
      const y = 34 + sparkleRng() * (layout.height - 68);
      const radius = 4.2 + sparkleRng() * 4.8;
      backdrop.appendChild(svgEl('path', {
        d: sparklePath(x, y, radius),
        fill: '#e8f5ff',
        opacity: (0.32 + sparkleRng() * 0.34).toFixed(2),
      }));
    }

    // orbit / timeline guides
    if (compact) {
      backdrop.appendChild(svgEl('line', {
        x1: 360,
        y1: 70,
        x2: 360,
        y2: layout.height - 52,
        class: 'map-guide',
      }));
      layout.centers.forEach((center) => {
        backdrop.appendChild(svgEl('circle', {
          cx: 360,
          cy: center.y,
          r: 2.2,
          fill: '#8ea3c7',
          opacity: '.42',
        }));
        backdrop.appendChild(svgEl('line', {
          x1: 344,
          y1: center.y,
          x2: 376,
          y2: center.y,
          class: 'map-guide',
        }));
      });
    } else {
      backdrop.appendChild(svgEl('ellipse', {
        cx: 600,
        cy: 400,
        rx: 360,
        ry: 250,
        class: 'map-orbit',
      }));
      backdrop.appendChild(svgEl('ellipse', {
        cx: 600,
        cy: 400,
        rx: 268,
        ry: 184,
        class: 'map-orbit map-orbit--inner',
      }));
      layout.centers.forEach((center) => {
        backdrop.appendChild(svgEl('path', {
          d: `M${center.x - 5} ${center.y}h10M${center.x} ${center.y - 5}v10`,
          class: 'map-tick',
        }));
      });
      const cornerLabels = [
        ['RA 12h 45m', 34, 38, 'start'],
        ['DEC +21°', 1166, 38, 'end'],
        [`STARRY NOTES / ${String(monthGroups.length).padStart(2, '0')} CONSTELLATIONS`, 34, 772, 'start'],
        ['OBSERVATION LOG · 2026', 1166, 772, 'end'],
      ];
      cornerLabels.forEach(([text, x, y, anchor]) => {
        const label = svgEl('text', { x, y, 'text-anchor': anchor, class: 'map-corner' });
        label.textContent = text;
        backdrop.appendChild(label);
      });
    }

    // plan clusters + star points
    const clusters = monthGroups.map((group, groupIndex) => {
      const center = layout.centers[groupIndex];
      const radius = groupRadius(group.items.length, compact);
      const points = pointsForGroup(group, center, radius);
      return { group, center, radius, points, groupIndex };
    });

    // month nebula glows
    clusters.forEach((cluster) => {
      const category = dominantCategory(cluster.group);
      const glow = svgEl('circle', {
        cx: cluster.center.x.toFixed(1),
        cy: cluster.center.y.toFixed(1),
        r: (cluster.radius * (compact ? 1.75 : 1.95)).toFixed(1),
        fill: `url(#mapNebula${category === 'tech' ? 'Tech' : category === 'daily' ? 'Daily' : 'Essay'})`,
        opacity: '.62',
        class: 'map-cluster-glow',
      });
      backdrop.appendChild(glow);
      if (!glowEls.has(cluster.group.month)) glowEls.set(cluster.group.month, []);
      glowEls.get(cluster.group.month).push(glow);
    });

    // constellation lines
    const linesGroup = svgEl('g', { class: `map-lines${state.lines ? '' : ' is-off'}`, 'aria-hidden': 'true' });
    clusters.forEach((cluster) => {
      minimumSpanningEdges(cluster.points).forEach((edge) => {
        const line = svgEl('line', {
          x1: edge.from.x.toFixed(1),
          y1: edge.from.y.toFixed(1),
          x2: edge.to.x.toFixed(1),
          y2: edge.to.y.toFixed(1),
          class: 'map-line',
        });
        line.dataset.from = String(edge.from.item.idx);
        line.dataset.to = String(edge.to.item.idx);
        linesGroup.appendChild(line);
        lineEls.push(line);
      });
    });
    svg.appendChild(linesGroup);

    // stars
    const starsGroup = svgEl('g', { class: 'map-stars' });
    clusters.forEach((cluster) => {
      cluster.points.forEach(({ item, x, y }) => {
        const boost = compact ? 1.24 : 1;
        const radius = (2.1 + Math.min(item.readingTime, 40) * 0.095) * boost;
        const hitRadius = radius + (compact ? 16 : 11);
        const isLatest = latestItem && item.idx === latestItem.idx;
        const anchor = svgEl('a', {
          href: item.href,
          class: `map-star cat-${CATEGORY_COLORS[item.category]}${isLatest ? ' is-latest' : ''}`,
          'data-index': item.idx,
          'aria-label': starLabel(item),
          tabindex: '0',
        });
        anchor.dataset.category = item.category;

        const title = svgEl('title');
        title.textContent = `${item.title} · ${dateLabel(item)}`;
        anchor.appendChild(title);

        anchor.appendChild(svgEl('circle', {
          cx: x.toFixed(1),
          cy: y.toFixed(1),
          r: (radius * 3.25).toFixed(2),
          class: 'map-star-glow',
        }));
        anchor.appendChild(svgEl('circle', {
          cx: x.toFixed(1),
          cy: y.toFixed(1),
          r: radius.toFixed(2),
          class: 'map-star-core',
        }));
        if (isLatest) {
          anchor.appendChild(svgEl('circle', {
            cx: x.toFixed(1),
            cy: y.toFixed(1),
            r: (radius + 5.8).toFixed(2),
            class: 'map-star-ring',
          }));
        }
        anchor.appendChild(svgEl('circle', {
          cx: x.toFixed(1),
          cy: y.toFixed(1),
          r: hitRadius.toFixed(2),
          class: 'map-star-hit',
        }));

        anchor.addEventListener('mouseenter', () => selectStar(item.idx));
        anchor.addEventListener('focus', () => selectStar(item.idx));
        starsGroup.appendChild(anchor);
        starEls.set(item.idx, anchor);
      });
    });
    svg.appendChild(starsGroup);

    // month labels
    const labelsGroup = svgEl('g', { class: 'map-labels', 'aria-hidden': 'true' });
    clusters.forEach((cluster) => {
      const labelPosition = labelGeometry(cluster.center, cluster.radius, compact);
      const group = svgEl('g', {
        class: 'map-label',
        'data-month': cluster.group.month,
      });
      const name = svgEl('text', {
        x: labelPosition.x.toFixed(1),
        y: labelPosition.y.toFixed(1),
        'text-anchor': labelPosition.anchor,
        class: 'map-month-name',
      });
      name.textContent = cluster.group.month.replace('-', '.');
      const count = svgEl('text', {
        x: labelPosition.x.toFixed(1),
        y: (labelPosition.y + 17).toFixed(1),
        'text-anchor': labelPosition.anchor,
        class: 'map-month-count',
      });
      count.textContent = `${cluster.group.items.length} 篇`;
      group.append(name, count);
      labelsGroup.appendChild(group);
      labelEls.set(cluster.group.month, { group, count });
    });
    svg.appendChild(labelsGroup);

    applyFilter();
  };

  /* ------------------------------------------------------------------------
     Detail panel
     ------------------------------------------------------------------------ */
  const detailTitleLink = document.getElementById('mapDetailTitle');
  const detailDesc = document.getElementById('mapDetailDesc');
  const detailTags = document.getElementById('mapDetailTags');
  const detailLink = document.getElementById('mapDetailLink');
  const detailDate = document.getElementById('mapDetailDate');
  const detailCategory = document.getElementById('mapDetailCat');
  const detailTime = document.getElementById('mapDetailTime');
  const detailMonth = document.getElementById('mapDetailMonth');

  const updateDetail = (item) => {
    if (!item) return;
    if (detailTitleLink) {
      detailTitleLink.textContent = item.title;
      detailTitleLink.href = item.href;
    }
    if (detailLink) {
      detailLink.href = item.href;
      detailLink.setAttribute('aria-label', `阅读：${item.title}`);
    }
    if (detailDesc) {
      detailDesc.textContent = item.summary || `记录于 ${dateLabel(item)} 的一篇日志。`;
    }
    if (detailDate) detailDate.textContent = dateLabel(item);
    if (detailCategory) detailCategory.textContent = CATEGORY_LABELS[item.category];
    if (detailTime) detailTime.textContent = `约 ${item.readingTime} 分钟阅读`;
    if (detailMonth) {
      detailMonth.textContent = `${item.month.replace('-', '.')} 星座`;
      detailMonth.dataset.cat = item.category;
    }
    if (detailTags) {
      detailTags.replaceChildren();
      item.tags.forEach((tag) => {
        const tagLink = document.createElement('a');
        tagLink.className = 'tag-pill';
        tagLink.href = `articles.html?tag=${encodeURIComponent(tag)}`;
        tagLink.textContent = tag;
        detailTags.appendChild(tagLink);
      });
      if (!item.tags.length) {
        const empty = document.createElement('span');
        empty.className = 'map-detail-tag-empty';
        empty.textContent = '未标签';
        detailTags.appendChild(empty);
      }
    }
  };

  const selectStar = (index) => {
    const item = byIndex.get(index);
    if (!item) return;
    state.currentIdx = index;
    starEls.forEach((el, key) => {
      el.classList.toggle('is-current', key === index);
    });
    updateDetail(item);
  };

  const categoryVisible = (category) => state.filter === 'all' || category === state.filter;

  const findLatestVisible = () => {
    const sorted = items.slice().sort((a, b) => b.dateISO.localeCompare(a.dateISO) || a.idx - b.idx);
    return sorted.find((item) => categoryVisible(item.category)) || null;
  };

  /* ------------------------------------------------------------------------
     Index rendering
     ------------------------------------------------------------------------ */
  const buildIndex = () => {
    indexRoot.replaceChildren();
    monthIndexRefs = [];
    indexLinks = [];
    const monthsDesc = monthGroups.slice().sort((a, b) => b.month.localeCompare(a.month));

    monthsDesc.forEach((group) => {
      const details = document.createElement('details');
      details.className = 'map-month';
      details.dataset.month = group.month;

      const summary = document.createElement('summary');
      const monthLabel = document.createElement('span');
      monthLabel.className = 'map-index-month';
      monthLabel.textContent = group.month.replace('-', '.');
      const countLabel = document.createElement('span');
      countLabel.className = 'map-index-count';
      countLabel.textContent = `${group.items.length} 篇`;
      summary.append(monthLabel, countLabel);
      details.appendChild(summary);

      const list = document.createElement('ul');
      list.className = 'map-month-list';

      // newest first within the month for easier scanning
      group.items.slice().reverse().forEach((item) => {
        const li = document.createElement('li');
        const link = document.createElement('a');
        link.href = item.href;
        link.dataset.cat = item.category;
        link.dataset.index = String(item.idx);
        const day = document.createElement('span');
        day.className = 'map-index-day';
        day.textContent = item.dateISO.slice(8, 10);
        const title = document.createElement('span');
        title.className = 'map-index-title';
        title.textContent = item.title;
        link.append(day, title);
        link.addEventListener('mouseenter', () => selectStar(item.idx));
        link.addEventListener('focus', () => selectStar(item.idx));
        li.appendChild(link);
        list.appendChild(li);
        indexLinks.push({ link, li, item });
      });

      details.appendChild(list);
      details.addEventListener('toggle', syncExpandButton);
      indexRoot.appendChild(details);
      monthIndexRefs.push({
        month: group.month,
        details,
        countLabel,
        links: indexLinks.filter((entry) => entry.item.month === group.month),
      });
    });

    syncExpandButton();
  };

  const visibleIndexDetails = () => monthIndexRefs.filter((entry) => !entry.details.hidden);

  const syncExpandButton = () => {
    if (!expandAllButton) return;
    const visible = visibleIndexDetails();
    const expanded = visible.length > 0 && visible.every((entry) => entry.details.open);
    expandAllButton.setAttribute('aria-expanded', String(expanded));
    expandAllButton.textContent = expanded ? '收起全部' : '展开全部';
  };

  /* ------------------------------------------------------------------------
     Filtering and shared visual state
     ------------------------------------------------------------------------ */
  const updateChips = () => {
    filterButtons.forEach((button) => {
      const active = button.dataset.mapFilter === state.filter;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });
  };

  const updateLegendCounts = () => {
    document.querySelectorAll('[data-map-count]').forEach((el) => {
      const key = el.dataset.mapCount;
      el.textContent = String(categoryCounts[key] || 0);
    });
  };

  const applyFilter = () => {
    updateChips();
    updateLegendCounts();

    let visibleCount = 0;
    const visibleByMonth = new Map(monthGroups.map((group) => [group.month, 0]));

    // stars
    starEls.forEach((el, idx) => {
      const item = byIndex.get(idx);
      const visible = Boolean(item && categoryVisible(item.category));
      el.style.display = visible ? '' : 'none';
      el.classList.toggle('is-filtered-out', !visible);
      if (visible) {
        visibleCount += 1;
        visibleByMonth.set(item.month, (visibleByMonth.get(item.month) || 0) + 1);
      }
    });

    // lines
    lineEls.forEach((line) => {
      const from = byIndex.get(Number(line.dataset.from));
      const to = byIndex.get(Number(line.dataset.to));
      line.style.display = from && to && categoryVisible(from.category) && categoryVisible(to.category) ? '' : 'none';
    });

    // month labels and cluster glows
    labelEls.forEach(({ group, count }, month) => {
      const countForMonth = visibleByMonth.get(month) || 0;
      group.classList.toggle('is-empty', countForMonth === 0);
      count.textContent = `${countForMonth} 篇`;
      (glowEls.get(month) || []).forEach((glow) => {
        glow.style.opacity = countForMonth === 0 ? '.18' : '';
      });
    });

    // index groups
    monthIndexRefs.forEach((entry) => {
      let visibleForMonth = 0;
      entry.links.forEach(({ li, item }) => {
        const visible = categoryVisible(item.category);
        li.hidden = !visible;
        if (visible) visibleForMonth += 1;
      });
      entry.countLabel.textContent = `${visibleForMonth} 篇`;
      entry.details.hidden = visibleForMonth === 0;
    });
    syncExpandButton();

    if (visibleCountEl) visibleCountEl.textContent = String(visibleCount);

    // if the current star was filtered out, move to the latest visible one
    const current = byIndex.get(state.currentIdx);
    if (!current || !categoryVisible(current.category)) {
      const fallback = findLatestVisible();
      if (fallback) selectStar(fallback.idx);
    } else {
      selectStar(current.idx);
    }
  };

  /* ------------------------------------------------------------------------
     Events
     ------------------------------------------------------------------------ */
  filterButtons.forEach((button) => {
    button.addEventListener('click', () => {
      state.filter = button.dataset.mapFilter || 'all';
      applyFilter();
    });
  });

  linesToggle?.addEventListener('click', () => {
    state.lines = !state.lines;
    linesToggle.setAttribute('aria-pressed', String(state.lines));
    const linesGroup = svg.querySelector('.map-lines');
    if (linesGroup) linesGroup.classList.toggle('is-off', !state.lines);
  });

  expandAllButton?.addEventListener('click', () => {
    const visible = visibleIndexDetails();
    if (!visible.length) return;
    const allOpen = visible.every((entry) => entry.details.open);
    visible.forEach((entry) => {
      entry.details.open = !allOpen;
    });
    syncExpandButton();
  });

  const handleBreakpointChange = (event) => {
    if (event.matches !== svg.classList.contains('is-compact')) renderMap();
  };
  if (compactQuery.addEventListener) compactQuery.addEventListener('change', handleBreakpointChange);
  else compactQuery.addListener(handleBreakpointChange);

  // shared util for index hover detail
  const syncExpandButtonSafe = syncExpandButton;

  buildIndex();
  updateLegendCounts();
  renderMap();
  selectStar(state.currentIdx ?? latestItem?.idx);

  // keep an index of the current detail panel visible under the initial data
  if (detailRoot) detailRoot.dataset.ready = 'true';

  // no-op reference to avoid unused warnings in some linters
  void syncExpandButtonSafe;
})();
