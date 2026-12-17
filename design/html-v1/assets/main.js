(() => {
  'use strict';

  const root = document.documentElement;
  const body = document.body;
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => Array.from(scope.querySelectorAll(selector));
  const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[char]));

  /* ------------------------------------------------------------------------
     Toast
     ------------------------------------------------------------------------ */
  const toast = $('#toast');
  let toastTimer = 0;

  function showToast(message) {
    if (!toast) return;
    toast.textContent = message;
    toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toast.classList.remove('is-visible'), 2200);
  }

  /* Placeholder links in this design draft */
  document.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target : null;
    const link = target ? target.closest('a[href="#"]') : null;
    if (!link) return;
    event.preventDefault();
    showToast('这是设计稿里的占位链接，正式版会接入完整页面');
  });

  const shortcutLabel = $('[data-search-kbd]');
  if (shortcutLabel) {
    shortcutLabel.textContent = /Mac|iPhone|iPad/i.test(navigator.platform || '') ? '⌘ K' : 'Ctrl K';
  }

  /* ------------------------------------------------------------------------
     Theme
     ------------------------------------------------------------------------ */
  const themeToggle = $('#themeToggle');

  function syncThemeButton() {
    if (!themeToggle) return;
    const isLight = root.dataset.theme === 'light';
    const label = isLight ? '切换到深色主题' : '切换到浅色主题';
    themeToggle.setAttribute('aria-label', label);
    themeToggle.setAttribute('title', label);
  }

  syncThemeButton();

  themeToggle?.addEventListener('click', () => {
    const next = root.dataset.theme === 'light' ? 'dark' : 'light';
    root.dataset.theme = next;
    try {
      localStorage.setItem('sn-theme', next);
    } catch (error) {}
    syncThemeButton();
    document.dispatchEvent(new CustomEvent('sn:themechange'));
  });

  /* ------------------------------------------------------------------------
     Header scroll state + mobile navigation
     ------------------------------------------------------------------------ */
  const header = $('.site-header');

  function syncHeader() {
    if (header) header.classList.toggle('is-scrolled', window.scrollY > 16);
  }

  syncHeader();
  window.addEventListener('scroll', syncHeader, { passive: true });

  const menuToggle = $('#menuToggle');
  const mobileNav = $('#mobileNav');

  function closeMenu() {
    if (!menuToggle || !mobileNav) return;
    menuToggle.setAttribute('aria-expanded', 'false');
    menuToggle.setAttribute('aria-label', '打开菜单');
    mobileNav.hidden = true;
  }

  function openMenu() {
    if (!menuToggle || !mobileNav) return;
    menuToggle.setAttribute('aria-expanded', 'true');
    menuToggle.setAttribute('aria-label', '关闭菜单');
    mobileNav.hidden = false;
  }

  menuToggle?.addEventListener('click', () => {
    if (!mobileNav) return;
    if (mobileNav.hidden) openMenu();
    else closeMenu();
  });

  $$('#mobileNav a').forEach((link) => link.addEventListener('click', closeMenu));

  window.addEventListener('resize', () => {
    if (window.innerWidth > 900) closeMenu();
  }, { passive: true });

  /* ------------------------------------------------------------------------
     Starfield canvas
     ------------------------------------------------------------------------ */
  const canvas = $('#stars');

  if (canvas && canvas.getContext) {
    const ctx = canvas.getContext('2d');
    let width = 0;
    let height = 0;
    let stars = [];

    const buildStars = () => {
      const count = Math.min(180, Math.max(60, Math.round(width * height / 9000)));
      stars = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        radius: Math.random() * 1.1 + 0.25,
        alpha: Math.random() * 0.55 + 0.18,
        speed: Math.random() * 0.9 + 0.25,
        phase: Math.random() * Math.PI * 2,
      }));
    };

    const draw = (time = 0) => {
      ctx.clearRect(0, 0, width, height);
      const light = root.dataset.theme === 'light';
      for (const star of stars) {
        const twinkle = 0.6 + 0.4 * Math.sin(time * 0.001 * star.speed + star.phase);
        const alpha = star.alpha * twinkle * (light ? 0.5 : 1);
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
        ctx.fillStyle = light
          ? `rgba(60, 88, 150, ${alpha})`
          : `rgba(214, 228, 255, ${alpha})`;
        ctx.fill();
      }
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildStars();
    };

    resize();

    if (prefersReducedMotion) {
      draw(0);
      document.addEventListener('sn:themechange', () => draw(0));
    } else {
      const loop = (time) => {
        draw(time);
        window.requestAnimationFrame(loop);
      };
      window.requestAnimationFrame(loop);
    }

    let resizeTimer = 0;
    window.addEventListener('resize', () => {
      window.clearTimeout(resizeTimer);
      resizeTimer = window.setTimeout(() => {
        resize();
        if (prefersReducedMotion) draw(0);
      }, 150);
    }, { passive: true });
  }

  /* ------------------------------------------------------------------------
     Reveal on scroll
     ------------------------------------------------------------------------ */
  const revealElements = $$('.reveal');

  if (revealElements.length) {
    if (prefersReducedMotion || !('IntersectionObserver' in window)) {
      revealElements.forEach((element) => element.classList.add('is-in'));
    } else {
      const observer = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add('is-in');
          observer.unobserve(entry.target);
        });
      }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 });

      revealElements.forEach((element) => observer.observe(element));
    }
  }

  /* ------------------------------------------------------------------------
     Category filter
     ------------------------------------------------------------------------ */
  const articleIndex = $('[data-article-index]');

  if (!articleIndex) {
    const filterButtons = $$('.filter-chip');
    const filterItems = $$('[data-cat]');

    filterButtons.forEach((button) => {
      button.addEventListener('click', () => {
        const filter = button.dataset.filter || 'all';

        filterButtons.forEach((item) => {
          const active = item === button;
          item.classList.toggle('is-active', active);
          item.setAttribute('aria-pressed', String(active));
        });

        filterItems.forEach((item) => {
          const categories = (item.dataset.cat || '').split(/\s+/);
          const visible = filter === 'all' || categories.includes(filter);
          item.hidden = !visible;
          if (visible) item.classList.add('is-in');
        });
      });
    });
  }

  /* ------------------------------------------------------------------------
     Article index: real posts, pagination, category + tag filters
     ------------------------------------------------------------------------ */
  if (articleIndex && Array.isArray(window.STARRY_POSTS)) {
    const PAGE_SIZE = 10;
    const categoryLabels = { tech: '技术', daily: '日常', essay: '随笔' };
    const ARROW_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 17 17 7M8 7h9v9"/></svg>';
    const PREV_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 12H5M11 6l-6 6 6 6"/></svg>';
    const NEXT_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12h15M13 6l6 6-6 6"/></svg>';

    const posts = window.STARRY_POSTS
      .filter((post) => post && post.href)
      .slice()
      .sort((a, b) => (b.dateISO || '').localeCompare(a.dateISO || '') || (a.title || '').localeCompare(b.title || ''));
    const listEl = $('#articleList');
    const paginationEl = $('#articlePagination');
    const countEl = $('#articleCount');
    const tagFilterEl = $('#tagFilter');
    const categoryChips = $$('.filter-chip', articleIndex);
    const state = {
      category: 'all',
      page: 1,
      tag: (new URLSearchParams(window.location.search).get('tag') || '').trim(),
    };

    const getFilteredPosts = () => {
      const wantedTag = state.tag.toLowerCase();
      return posts.filter((post) => {
        if (state.category !== 'all' && post.category !== state.category) return false;
        if (!wantedTag) return true;
        const tags = Array.isArray(post.tags) ? post.tags : [];
        return tags.some((tag) => String(tag).toLowerCase() === wantedTag);
      });
    };

    const renderArticleRow = (post) => {
      const iso = /^\d{4}-\d{2}-\d{2}$/.test(post.dateISO || '')
        ? post.dateISO
        : (post.date || '').replace(/\./g, '-');
      const [year = '', month = '', day = ''] = iso.split('-');
      const category = categoryLabels[post.category] ? post.category : 'tech';
      const tags = Array.isArray(post.tags) ? post.tags : [];
      const readingTime = Number(post.readingTime) || 1;
      const tagHtml = tags.map((tag) => `<span class="tag-pill">${escapeHtml(tag)}</span>`).join('\n              ');
      return `<article class="article-row" data-cat="${category}">
          <div class="article-row-date" aria-hidden="true">
            <span class="row-day">${escapeHtml(day || '--')}</span>
            <span class="row-ym">${escapeHtml(year)}.${escapeHtml(month)}</span>
          </div>
          <div class="article-row-main">
            <div class="post-meta">
              <span class="post-cat">${categoryLabels[category]}</span>
              <span class="dot" aria-hidden="true"></span>
              <span>${readingTime} 分钟阅读</span>
            </div>
            <h2 class="row-title"><a href="${escapeHtml(post.href)}">${escapeHtml(post.title || '')}</a></h2>
            <p class="row-desc">${escapeHtml(post.summary || '')}</p>
            <div class="row-tags">
              ${tagHtml}
            </div>
          </div>
          <span class="post-arrow" aria-hidden="true">${ARROW_ICON}</span>
        </article>`;
    };

    const pageItems = (current, total) => {
      if (total <= 7) return Array.from({ length: total }, (_, index) => index + 1);
      if (current <= 4) return [1, 2, 3, 4, 'gap', total];
      if (current >= total - 3) return [1, 'gap', total - 3, total - 2, total - 1, total];
      return [1, 'gap', current - 1, current, current + 1, 'gap', total];
    };

    const syncControls = (filteredCount) => {
      categoryChips.forEach((chip) => {
        const active = (chip.dataset.filter || 'all') === state.category;
        chip.classList.toggle('is-active', active);
        chip.setAttribute('aria-pressed', String(active));
      });
      if (tagFilterEl) {
        tagFilterEl.hidden = !state.tag;
        if (state.tag) {
          tagFilterEl.textContent = `标签：${state.tag}  ×`;
          tagFilterEl.setAttribute('aria-label', `清除标签筛选：${state.tag}`);
        } else {
          tagFilterEl.textContent = '';
          tagFilterEl.removeAttribute('aria-label');
        }
      }
      if (countEl) {
        const hasFilter = state.category !== 'all' || Boolean(state.tag);
        countEl.textContent = hasFilter ? `筛选结果 · ${filteredCount} 篇` : `按日期倒序 · 共 ${posts.length} 篇`;
      }
    };

    const renderPagination = (totalPages) => {
      if (!paginationEl) return;
      paginationEl.hidden = totalPages <= 1;
      if (totalPages <= 1) {
        paginationEl.innerHTML = '';
        return;
      }
      const parts = [];
      parts.push(`<button class="page-number" type="button" data-page-nav="prev" aria-label="上一页"${state.page <= 1 ? ' disabled' : ''}>${PREV_ICON}</button>`);
      pageItems(state.page, totalPages).forEach((item) => {
        if (item === 'gap') {
          parts.push('<span class="page-gap" aria-hidden="true">…</span>');
          return;
        }
        const active = item === state.page;
        parts.push(`<button class="page-number${active ? ' is-active' : ''}" type="button" data-page="${item}" aria-label="第 ${item} 页"${active ? ' aria-current="page"' : ''}>${item}</button>`);
      });
      parts.push(`<button class="page-number" type="button" data-page-nav="next" aria-label="下一页"${state.page >= totalPages ? ' disabled' : ''}>${NEXT_ICON}</button>`);
      paginationEl.innerHTML = parts.join('\n        ');
    };

    const scrollToList = () => {
      const target = articleIndex.querySelector('.list-toolbar') || articleIndex;
      const top = target.getBoundingClientRect().top + window.scrollY - 96;
      window.scrollTo({ top: Math.max(0, top), behavior: prefersReducedMotion ? 'auto' : 'smooth' });
    };

    const renderPage = () => {
      const filtered = getFilteredPosts();
      const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
      state.page = Math.min(Math.max(1, state.page), totalPages);
      const start = (state.page - 1) * PAGE_SIZE;
      const pagePosts = filtered.slice(start, start + PAGE_SIZE);
      if (listEl) {
        listEl.innerHTML = pagePosts.length
          ? pagePosts.map(renderArticleRow).join('\n')
          : '<p class="article-empty">没有找到符合条件的文章，换个分类或标签试试。</p>';
      }
      syncControls(filtered.length);
      renderPagination(totalPages);
    };

    categoryChips.forEach((chip) => {
      chip.addEventListener('click', () => {
        state.category = chip.dataset.filter || 'all';
        state.page = 1;
        renderPage();
        scrollToList();
      });
    });

    tagFilterEl?.addEventListener('click', () => {
      state.tag = '';
      state.page = 1;
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete('tag');
        window.history.replaceState(null, '', url.toString());
      } catch (error) {}
      renderPage();
      scrollToList();
    });

    paginationEl?.addEventListener('click', (event) => {
      const button = event.target instanceof Element ? event.target.closest('button') : null;
      if (!button || button.disabled) return;
      const page = Number(button.dataset.page);
      if (Number.isFinite(page) && page > 0) {
        state.page = page;
      } else if (button.dataset.pageNav === 'prev') {
        state.page = Math.max(1, state.page - 1);
      } else if (button.dataset.pageNav === 'next') {
        state.page += 1;
      } else {
        return;
      }
      renderPage();
      scrollToList();
    });

    renderPage();
  }

  /* ------------------------------------------------------------------------
     Search dialog
     ------------------------------------------------------------------------ */
  const searchModal = $('#searchModal');
  const searchInput = $('#searchInput');
  const searchResults = $('#searchResults');
  const searchLabel = $('#searchLabel');
  const searchOpeners = $$('[data-search-open]');
  const searchClosers = $$('[data-search-close]');

  const SEARCH_INDEX = Array.isArray(window.STARRY_POSTS) ? window.STARRY_POSTS : [];

  let lastFocusedElement = null;

  function buildResult(item) {
    const link = document.createElement('a');
    link.className = 'search-result';
    link.href = item.href;

    const title = document.createElement('span');
    title.className = 'search-result-title';
    title.textContent = item.title;

    const meta = document.createElement('span');
    meta.className = 'search-result-meta';
    const tags = Array.isArray(item.tags) ? item.tags : [];
    meta.textContent = tags.length ? `${item.date} · ${tags.join(' / ')}` : item.date;

    link.append(title, meta);
    return link;
  }

  function renderSearchResults(query) {
    if (!searchResults) return;

    const keyword = query.trim();
    const normalized = keyword.toLowerCase();
    const matches = SEARCH_INDEX.filter((item) => {
      if (!normalized) return true;
      const tags = Array.isArray(item.tags) ? item.tags.join(' ') : '';
      const haystack = `${item.title || ''} ${tags} ${item.date || ''} ${item.keywords || ''}`.toLowerCase();
      return haystack.includes(normalized);
    }).slice(0, normalized ? 8 : 5);

    if (searchLabel) {
      searchLabel.textContent = normalized ? `搜索结果 · ${matches.length}` : '最近文章';
    }

    searchResults.replaceChildren();

    if (!matches.length) {
      const empty = document.createElement('p');
      empty.className = 'search-empty';
      empty.textContent = `没有找到与「${keyword}」相关的文章，换个关键词试试。`;
      searchResults.appendChild(empty);
      return;
    }

    const fragment = document.createDocumentFragment();
    matches.forEach((item) => fragment.appendChild(buildResult(item)));
    searchResults.appendChild(fragment);
  }

  function openSearch() {
    if (!searchModal) return;
    lastFocusedElement = document.activeElement;
    searchModal.hidden = false;
    body.classList.add('search-open');
    if (searchInput) {
      searchInput.value = '';
      renderSearchResults('');
      searchInput.focus();
    } else {
      renderSearchResults('');
    }
  }

  function closeSearch() {
    if (!searchModal || searchModal.hidden) return;
    searchModal.hidden = true;
    body.classList.remove('search-open');
    if (lastFocusedElement && typeof lastFocusedElement.focus === 'function') {
      lastFocusedElement.focus();
    }
    lastFocusedElement = null;
  }

  searchOpeners.forEach((button) => button.addEventListener('click', openSearch));
  searchClosers.forEach((element) => element.addEventListener('click', closeSearch));
  searchInput?.addEventListener('input', () => renderSearchResults(searchInput.value));

  searchModal?.addEventListener('keydown', (event) => {
    if (event.key !== 'Tab') return;
    const focusable = $$('a[href], button, input', searchModal).filter((element) => !element.hidden);
    if (!focusable.length) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  document.addEventListener('keydown', (event) => {
    const key = event.key.toLowerCase();

    if ((event.metaKey || event.ctrlKey) && key === 'k') {
      event.preventDefault();
      if (searchModal && searchModal.hidden) openSearch();
      else closeSearch();
      return;
    }

    if (event.key === 'Escape') {
      closeSearch();
      closeMenu();
    }
  });

  /* ------------------------------------------------------------------------
     Copy helpers (code blocks + article link)
     ------------------------------------------------------------------------ */
  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (error) {}
    }

    try {
      const area = document.createElement('textarea');
      area.value = text;
      area.setAttribute('readonly', '');
      area.style.position = 'fixed';
      area.style.top = '-1000px';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const copied = document.execCommand('copy');
      area.remove();
      return copied;
    } catch (error) {
      return false;
    }
  }

  $$('[data-copy]').forEach((button) => {
    button.addEventListener('click', async () => {
      const block = button.closest('.code-block');
      const code = block ? block.querySelector('pre code') : null;
      const copied = await copyText(code ? code.innerText : '');

      if (!copied) {
        showToast('复制失败，请手动选择代码');
        return;
      }

      const label = button.querySelector('span');
      button.classList.add('is-copied');
      if (label) label.textContent = '已复制';
      showToast('代码已复制');

      window.setTimeout(() => {
        button.classList.remove('is-copied');
        if (label) label.textContent = '复制';
      }, 1800);
    });
  });

  const shareButton = $('[data-copy-link]');

  if (shareButton) {
    shareButton.addEventListener('click', async () => {
      const copied = await copyText(window.location.href.split('#')[0]);

      if (!copied) {
        showToast('复制失败，请手动复制地址栏链接');
        return;
      }

      const label = shareButton.querySelector('span');
      shareButton.classList.add('is-copied');
      if (label) label.textContent = '已复制';
      showToast('文章链接已复制');

      window.setTimeout(() => {
        shareButton.classList.remove('is-copied');
        if (label) label.textContent = '复制链接';
      }, 1800);
    });
  }

  /* ------------------------------------------------------------------------
     Article reading progress + table of contents
     ------------------------------------------------------------------------ */
  const articleBody = $('#articleBody');

  if (articleBody) {
    const readingBar = $('#readingBar');
    const tocLinks = $$('.toc-nav a');
    const tocPercent = $('#tocPercent');
    const tocTrack = $('#tocTrack');
    const headings = tocLinks
      .map((link) => document.getElementById((link.getAttribute('href') || '').slice(1)))
      .filter(Boolean);

    const updateArticleProgress = () => {
      const documentElement = document.documentElement;
      const scrollable = documentElement.scrollHeight - window.innerHeight;
      const pageProgress = scrollable > 0 ? Math.min(1, Math.max(0, window.scrollY / scrollable)) : 0;
      if (readingBar) readingBar.style.transform = `scaleX(${pageProgress})`;

      const rect = articleBody.getBoundingClientRect();
      const viewportHeight = window.innerHeight;
      const articleTop = rect.top + window.scrollY;
      const start = articleTop - viewportHeight * 0.35;
      const end = articleTop + rect.height - viewportHeight * 0.65;
      const progress = Math.min(1, Math.max(0, (window.scrollY - start) / Math.max(1, end - start)));

      if (tocPercent) tocPercent.textContent = `${Math.round(progress * 100)}%`;
      if (tocTrack) tocTrack.style.transform = `scaleX(${progress})`;

      let current = headings[0] || null;
      const marker = 140;
      headings.forEach((heading) => {
        if (heading.getBoundingClientRect().top <= marker) current = heading;
      });

      tocLinks.forEach((link) => {
        const id = (link.getAttribute('href') || '').slice(1);
        link.classList.toggle('is-active', Boolean(current) && id === current.id);
      });
    };

    let articleFrame = 0;

    const scheduleArticleProgress = () => {
      if (articleFrame) return;
      articleFrame = window.requestAnimationFrame(() => {
        updateArticleProgress();
        articleFrame = 0;
      });
    };

    updateArticleProgress();
    window.addEventListener('scroll', scheduleArticleProgress, { passive: true });
    window.addEventListener('resize', scheduleArticleProgress, { passive: true });
  }
})();
