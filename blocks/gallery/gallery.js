import { createOptimizedPicture } from '../../scripts/aem.js';
import { moveInstrumentation } from '../../scripts/scripts.js';

const ITEMS_PER_PAGE = 8;
const SLIDESHOW_INTERVAL = 4000;

function isVideoUrl(url) {
  if (!url) return false;
  return /youtube\.com|youtu\.be|vimeo\.com|\.mp4|\.webm/i.test(url);
}

function getYouTubeId(url) {
  const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/);
  return m ? m[1] : null;
}

function loadFavorites() {
  try {
    return JSON.parse(localStorage.getItem('gallery-favorites') || '[]');
  } catch (e) {
    // storage unavailable
    return [];
  }
}

function saveFavorites(indices) {
  try {
    localStorage.setItem('gallery-favorites', JSON.stringify(indices));
  } catch (e) {
    // storage unavailable
  }
}

function parseItems(block) {
  const favorites = loadFavorites();
  return [...block.children].map((row, index) => {
    const cols = [...row.children];
    const imageCol = cols[0];
    const textCol = cols[1];
    const tagsCol = cols[2];

    const img = imageCol?.querySelector('img');
    const links = [...(imageCol?.querySelectorAll('a') || [])];
    const videoLink = links.find((a) => isVideoUrl(a.href));

    const titleEl = textCol?.querySelector('h1, h2, h3, h4, h5, h6');
    const title = titleEl?.textContent?.trim() || '';
    const descEls = [...(textCol?.querySelectorAll('p') || [])];
    const description = descEls.map((p) => p.textContent?.trim()).filter(Boolean).join(' ');

    const tagsText = tagsCol?.textContent?.trim() || '';
    const tags = tagsText
      ? tagsText.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean)
      : [];

    return {
      el: row,
      imageSrc: img?.src || null,
      imageAlt: img?.alt || title,
      videoUrl: videoLink?.href || null,
      title,
      description,
      tags,
      mediaType: videoLink ? 'video' : 'image',
      index,
      liked: favorites.includes(index),
    };
  });
}

function extractTags(items) {
  const s = new Set();
  items.forEach((item) => item.tags.forEach((tag) => s.add(tag)));
  return [...s].sort();
}

function filterAndSort(items, state) {
  let result = [...items];

  if (state.activeTags.length > 0) {
    result = result.filter((item) => state.activeTags.some((tag) => item.tags.includes(tag)));
  }

  if (state.searchQuery) {
    const q = state.searchQuery.toLowerCase();
    result = result.filter((item) => {
      const t = item.title.toLowerCase();
      const d = item.description.toLowerCase();
      return t.includes(q) || d.includes(q) || item.tags.some((tag) => tag.includes(q));
    });
  }

  switch (state.sortBy) {
    case 'title-asc':
      result.sort((a, b) => a.title.localeCompare(b.title));
      break;
    case 'title-desc':
      result.sort((a, b) => b.title.localeCompare(a.title));
      break;
    case 'date-asc':
      result.sort((a, b) => a.index - b.index);
      break;
    case 'date-desc':
      result.sort((a, b) => b.index - a.index);
      break;
    case 'popular':
      result.sort((a, b) => (b.liked ? 1 : 0) - (a.liked ? 1 : 0));
      break;
    default:
      break;
  }

  return result;
}

function createGalleryItem(item) {
  const card = document.createElement('div');
  card.className = 'gallery-item loading';
  card.dataset.index = item.index;

  const media = document.createElement('div');
  media.className = 'gallery-item-media';

  if (item.imageSrc) {
    const pic = createOptimizedPicture(item.imageSrc, item.imageAlt, false, [{ width: '750' }]);
    const imgEl = pic.querySelector('img');
    if (imgEl) {
      imgEl.addEventListener('load', () => card.classList.remove('loading'));
      imgEl.addEventListener('error', () => card.classList.remove('loading'));
    }
    media.append(pic);
  } else {
    card.classList.remove('loading');
  }

  if (item.mediaType === 'video') {
    const playIcon = document.createElement('div');
    playIcon.className = 'gallery-video-icon';
    playIcon.setAttribute('aria-hidden', 'true');
    playIcon.textContent = '\u25B6';
    media.append(playIcon);
  }

  const overlay = document.createElement('div');
  overlay.className = 'gallery-item-overlay';
  const caption = document.createElement('span');
  caption.className = 'gallery-item-caption';
  caption.textContent = item.title;
  overlay.append(caption);
  media.append(overlay);
  card.append(media);

  const info = document.createElement('div');
  info.className = 'gallery-item-info';
  if (item.title) {
    const h = document.createElement('h3');
    h.textContent = item.title;
    info.append(h);
  }
  if (item.description) {
    const p = document.createElement('p');
    p.textContent = item.description;
    info.append(p);
  }
  if (item.tags.length > 0) {
    const tagsDiv = document.createElement('div');
    tagsDiv.className = 'gallery-item-tags';
    item.tags.forEach((tag) => {
      const span = document.createElement('span');
      span.className = 'gallery-tag-badge';
      span.textContent = tag;
      tagsDiv.append(span);
    });
    info.append(tagsDiv);
  }
  card.append(info);

  const actions = document.createElement('div');
  actions.className = 'gallery-item-actions';
  const favBtn = document.createElement('button');
  favBtn.className = `gallery-favorite${item.liked ? ' active' : ''}`;
  favBtn.setAttribute('aria-label', item.liked ? 'Remove from favorites' : 'Add to favorites');
  favBtn.textContent = item.liked ? '\u2665' : '\u2661';
  actions.append(favBtn);

  const shareBtn = document.createElement('button');
  shareBtn.className = 'gallery-share';
  shareBtn.setAttribute('aria-label', 'Share');
  shareBtn.textContent = '\u2197';
  actions.append(shareBtn);
  card.append(actions);

  return card;
}

function renderGrid(state) {
  const visibleItems = state.filtered.slice(0, state.visible);
  state.grid.innerHTML = '';
  state.grid.dataset.view = state.viewMode;
  state.grid.style.setProperty('--gallery-columns', state.columns);

  visibleItems.forEach((item) => {
    const itemEl = createGalleryItem(item);
    moveInstrumentation(item.el, itemEl);
    state.grid.append(itemEl);
  });

  const loadMore = state.block.querySelector('.gallery-load-more');
  if (loadMore) {
    const hasMore = state.visible < state.filtered.length;
    loadMore.hidden = !hasMore;
    const countSpan = loadMore.querySelector('.gallery-count');
    if (countSpan) {
      const shown = Math.min(state.visible, state.filtered.length);
      countSpan.textContent = `Showing ${shown} of ${state.filtered.length}`;
    }
  }
}

function applyFilters(state) {
  state.filtered = filterAndSort(state.items, state);
  state.visible = Math.min(ITEMS_PER_PAGE, state.filtered.length);
  renderGrid(state);
}

function getDefaultColumns() {
  if (window.innerWidth < 600) return 1;
  if (window.innerWidth < 900) return 2;
  if (window.innerWidth < 1200) return 3;
  return 4;
}

function updateLightboxContent(state) {
  const lb = state.lightboxEl;
  if (!lb) return;
  const item = state.filtered[state.lightbox.index];
  if (!item) return;

  const mediaEl = lb.querySelector('.gallery-lightbox-media');
  mediaEl.innerHTML = '';
  mediaEl.style.transform = 'scale(1)';
  state.lightbox.zoom = 1;

  if (item.mediaType === 'video' && item.videoUrl) {
    const ytId = getYouTubeId(item.videoUrl);
    if (ytId) {
      const iframe = document.createElement('iframe');
      iframe.src = `https://www.youtube.com/embed/${ytId}?autoplay=1`;
      iframe.setAttribute('allowfullscreen', '');
      iframe.setAttribute('allow', 'autoplay');
      iframe.className = 'gallery-lightbox-video';
      mediaEl.append(iframe);
    } else {
      const video = document.createElement('video');
      video.src = item.videoUrl;
      video.controls = true;
      video.autoplay = true;
      video.className = 'gallery-lightbox-video';
      mediaEl.append(video);
    }
  } else if (item.imageSrc) {
    const imgEl = document.createElement('img');
    imgEl.src = item.imageSrc;
    imgEl.alt = item.imageAlt;
    imgEl.className = 'gallery-lightbox-img';
    mediaEl.append(imgEl);
  }

  const titleEl = lb.querySelector('.gallery-lightbox-title');
  const descEl = lb.querySelector('.gallery-lightbox-desc');
  const counterEl = lb.querySelector('.gallery-lightbox-counter');
  if (titleEl) titleEl.textContent = item.title;
  if (descEl) descEl.textContent = item.description;
  if (counterEl) counterEl.textContent = `${state.lightbox.index + 1} / ${state.filtered.length}`;

  lb.querySelectorAll('.gallery-dot').forEach((dot, i) => {
    dot.classList.toggle('active', i === state.lightbox.index);
  });
}

function stopSlideshow(state) {
  state.slideshow.active = false;
  const playBtn = state.lightboxEl?.querySelector('.gallery-slideshow-play');
  if (playBtn) playBtn.textContent = '\u25B6';
  if (state.slideshow.interval) {
    clearInterval(state.slideshow.interval);
    state.slideshow.interval = null;
  }
  const bar = state.lightboxEl?.querySelector('.gallery-slideshow-bar');
  if (bar) {
    bar.style.transition = 'none';
    bar.style.width = '0%';
  }
}

function navigateLightbox(state, direction) {
  const total = state.filtered.length;
  if (total === 0) return;
  state.lightbox.index = (state.lightbox.index + direction + total) % total;
  updateLightboxContent(state);
}

function closeLightbox(state) {
  state.lightbox.open = false;
  state.lightboxEl.hidden = true;
  document.body.style.overflow = '';
  stopSlideshow(state);
}

function startSlideshow(state) {
  state.slideshow.active = true;
  const playBtn = state.lightboxEl.querySelector('.gallery-slideshow-play');
  if (playBtn) playBtn.textContent = '\u23F8';

  const bar = state.lightboxEl.querySelector('.gallery-slideshow-bar');
  const resetBar = () => {
    if (!bar) return;
    bar.style.transition = 'none';
    bar.style.width = '0%';
    requestAnimationFrame(() => {
      bar.style.transition = `width ${SLIDESHOW_INTERVAL}ms linear`;
      bar.style.width = '100%';
    });
  };
  resetBar();

  state.slideshow.interval = setInterval(() => {
    navigateLightbox(state, 1);
    resetBar();
  }, SLIDESHOW_INTERVAL);
}

function zoomLightbox(state, delta) {
  const mediaEl = state.lightboxEl.querySelector('.gallery-lightbox-media');
  state.lightbox.zoom = Math.max(0.5, Math.min(4, state.lightbox.zoom + delta));
  mediaEl.style.transform = `scale(${state.lightbox.zoom})`;
}

function openLightbox(state, index) {
  state.lightbox.open = true;
  state.lightbox.index = index;
  state.lightbox.zoom = 1;
  state.lightboxEl.hidden = false;
  document.body.style.overflow = 'hidden';

  const dotsContainer = state.lightboxEl.querySelector('.gallery-lightbox-dots');
  dotsContainer.innerHTML = '';
  state.filtered.forEach((_, i) => {
    const dot = document.createElement('button');
    dot.className = `gallery-dot${i === index ? ' active' : ''}`;
    dot.setAttribute('aria-label', `Go to item ${i + 1}`);
    dot.addEventListener('click', () => {
      state.lightbox.index = i;
      updateLightboxContent(state);
    });
    dotsContainer.append(dot);
  });

  updateLightboxContent(state);
  state.lightboxEl.querySelector('.gallery-lightbox-close')?.focus();
}

function createLightbox(state) {
  const lb = document.createElement('div');
  lb.className = 'gallery-lightbox';
  lb.hidden = true;
  lb.setAttribute('role', 'dialog');
  lb.setAttribute('aria-modal', 'true');
  lb.setAttribute('aria-label', 'Gallery lightbox');

  const backdrop = document.createElement('div');
  backdrop.className = 'gallery-lightbox-backdrop';

  const content = document.createElement('div');
  content.className = 'gallery-lightbox-content';

  const closeBtn = document.createElement('button');
  closeBtn.className = 'gallery-lightbox-close';
  closeBtn.setAttribute('aria-label', 'Close lightbox');
  closeBtn.textContent = '\u2715';

  const prevBtn = document.createElement('button');
  prevBtn.className = 'gallery-lightbox-prev';
  prevBtn.setAttribute('aria-label', 'Previous');
  prevBtn.textContent = '\u2039';

  const nextBtn = document.createElement('button');
  nextBtn.className = 'gallery-lightbox-next';
  nextBtn.setAttribute('aria-label', 'Next');
  nextBtn.textContent = '\u203A';

  const mediaEl = document.createElement('div');
  mediaEl.className = 'gallery-lightbox-media';

  const infoEl = document.createElement('div');
  infoEl.className = 'gallery-lightbox-info';
  const lbTitle = document.createElement('h3');
  lbTitle.className = 'gallery-lightbox-title';
  const lbDesc = document.createElement('p');
  lbDesc.className = 'gallery-lightbox-desc';
  const lbCounter = document.createElement('span');
  lbCounter.className = 'gallery-lightbox-counter';
  infoEl.append(lbTitle, lbDesc, lbCounter);

  const zoomControls = document.createElement('div');
  zoomControls.className = 'gallery-lightbox-zoom-controls';
  const zoomInBtn = document.createElement('button');
  zoomInBtn.setAttribute('aria-label', 'Zoom in');
  zoomInBtn.textContent = '+';
  const zoomOutBtn = document.createElement('button');
  zoomOutBtn.setAttribute('aria-label', 'Zoom out');
  zoomOutBtn.textContent = '\u2212';
  zoomControls.append(zoomInBtn, zoomOutBtn);

  content.append(closeBtn, prevBtn, nextBtn, mediaEl, infoEl, zoomControls);

  const dots = document.createElement('div');
  dots.className = 'gallery-lightbox-dots';

  const slideshowBar = document.createElement('div');
  slideshowBar.className = 'gallery-lightbox-slideshow';
  const playBtn = document.createElement('button');
  playBtn.className = 'gallery-slideshow-play';
  playBtn.setAttribute('aria-label', 'Toggle slideshow');
  playBtn.textContent = '\u25B6';
  const progress = document.createElement('div');
  progress.className = 'gallery-slideshow-progress';
  const bar = document.createElement('div');
  bar.className = 'gallery-slideshow-bar';
  progress.append(bar);
  slideshowBar.append(playBtn, progress);

  lb.append(backdrop, content, dots, slideshowBar);

  closeBtn.addEventListener('click', () => closeLightbox(state));
  backdrop.addEventListener('click', () => closeLightbox(state));
  prevBtn.addEventListener('click', () => navigateLightbox(state, -1));
  nextBtn.addEventListener('click', () => navigateLightbox(state, 1));
  zoomInBtn.addEventListener('click', () => zoomLightbox(state, 0.5));
  zoomOutBtn.addEventListener('click', () => zoomLightbox(state, -0.5));
  playBtn.addEventListener('click', () => {
    if (state.slideshow.active) stopSlideshow(state);
    else startSlideshow(state);
  });

  document.addEventListener('keydown', (e) => {
    if (!state.lightbox.open) return;
    const { key } = e;
    if (key === 'Escape') closeLightbox(state);
    else if (key === 'ArrowLeft') navigateLightbox(state, -1);
    else if (key === 'ArrowRight') navigateLightbox(state, 1);
    else if (key === '+' || key === '=') zoomLightbox(state, 0.5);
    else if (key === '-') zoomLightbox(state, -0.5);
  });

  mediaEl.addEventListener('wheel', (e) => {
    if (!state.lightbox.open) return;
    e.preventDefault();
    zoomLightbox(state, e.deltaY > 0 ? -0.2 : 0.2);
  }, { passive: false });

  let touchStartX = 0;
  lb.addEventListener('touchstart', (e) => {
    touchStartX = e.touches[0].clientX;
  }, { passive: true });
  lb.addEventListener('touchend', (e) => {
    const deltaX = e.changedTouches[0].clientX - touchStartX;
    if (Math.abs(deltaX) > 50) navigateLightbox(state, deltaX > 0 ? -1 : 1);
  }, { passive: true });

  return lb;
}

function createToolbar(state, allTags) {
  const toolbar = document.createElement('div');
  toolbar.className = 'gallery-toolbar';

  const searchWrap = document.createElement('div');
  searchWrap.className = 'gallery-search';
  const searchInput = document.createElement('input');
  searchInput.type = 'text';
  searchInput.placeholder = 'Search gallery\u2026';
  searchInput.setAttribute('aria-label', 'Search gallery');
  let searchTimer;
  searchInput.addEventListener('input', () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => {
      state.searchQuery = searchInput.value;
      applyFilters(state);
    }, 250);
  });
  searchWrap.append(searchInput);
  toolbar.append(searchWrap);

  const filters = document.createElement('div');
  filters.className = 'gallery-filters';
  const allBtn = document.createElement('button');
  allBtn.className = 'gallery-filter active';
  allBtn.textContent = 'All';
  allBtn.addEventListener('click', () => {
    state.activeTags = [];
    filters.querySelectorAll('.gallery-filter').forEach((btn) => btn.classList.remove('active'));
    allBtn.classList.add('active');
    applyFilters(state);
  });
  filters.append(allBtn);

  allTags.forEach((tag) => {
    const btn = document.createElement('button');
    btn.className = 'gallery-filter';
    btn.textContent = tag.charAt(0).toUpperCase() + tag.slice(1);
    btn.addEventListener('click', () => {
      const idx = state.activeTags.indexOf(tag);
      if (idx >= 0) {
        state.activeTags.splice(idx, 1);
        btn.classList.remove('active');
      } else {
        state.activeTags.push(tag);
        btn.classList.add('active');
      }
      allBtn.classList.toggle('active', state.activeTags.length === 0);
      applyFilters(state);
    });
    filters.append(btn);
  });
  toolbar.append(filters);

  const controls = document.createElement('div');
  controls.className = 'gallery-controls';

  const views = document.createElement('div');
  views.className = 'gallery-views';
  const viewModes = [
    { mode: 'grid', label: 'Grid view', icon: '\u229E' },
    { mode: 'masonry', label: 'Masonry view', icon: '\u229F' },
    { mode: 'list', label: 'List view', icon: '\u2630' },
  ];
  viewModes.forEach(({ mode, label, icon }) => {
    const btn = document.createElement('button');
    btn.className = `gallery-view-btn${mode === state.viewMode ? ' active' : ''}`;
    btn.setAttribute('aria-label', label);
    btn.textContent = icon;
    btn.addEventListener('click', () => {
      state.viewMode = mode;
      views.querySelectorAll('.gallery-view-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      renderGrid(state);
    });
    views.append(btn);
  });
  controls.append(views);

  const sortWrap = document.createElement('div');
  sortWrap.className = 'gallery-sort';
  const sortSelect = document.createElement('select');
  sortSelect.setAttribute('aria-label', 'Sort gallery');
  [
    ['default', 'Sort by'],
    ['title-asc', 'Title A\u2192Z'],
    ['title-desc', 'Title Z\u2192A'],
    ['date-asc', 'Oldest first'],
    ['date-desc', 'Newest first'],
    ['popular', 'Most popular'],
  ].forEach(([value, label]) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    sortSelect.append(option);
  });
  sortSelect.addEventListener('change', () => {
    state.sortBy = sortSelect.value;
    applyFilters(state);
  });
  sortWrap.append(sortSelect);
  controls.append(sortWrap);

  const colWrap = document.createElement('div');
  colWrap.className = 'gallery-col-slider';
  const colLabel = document.createElement('label');
  const colText = document.createTextNode('Columns ');
  const colInput = document.createElement('input');
  colInput.type = 'range';
  colInput.min = '1';
  colInput.max = '6';
  colInput.value = String(state.columns);
  colInput.setAttribute('aria-label', 'Number of columns');
  const colValue = document.createElement('span');
  colValue.className = 'gallery-col-value';
  colValue.textContent = state.columns;
  colInput.addEventListener('input', () => {
    state.columns = parseInt(colInput.value, 10);
    colValue.textContent = state.columns;
    state.grid.style.setProperty('--gallery-columns', state.columns);
  });
  colLabel.append(colText, colInput, colValue);
  colWrap.append(colLabel);
  controls.append(colWrap);

  const slideshowBtn = document.createElement('button');
  slideshowBtn.className = 'gallery-slideshow-btn';
  slideshowBtn.textContent = '\u25B6 Slideshow';
  slideshowBtn.addEventListener('click', () => {
    if (state.filtered.length > 0) {
      openLightbox(state, 0);
      startSlideshow(state);
    }
  });
  controls.append(slideshowBtn);

  toolbar.append(controls);
  return toolbar;
}

function setupEventDelegation(state) {
  state.grid.addEventListener('click', (e) => {
    const card = e.target.closest('.gallery-item');
    if (!card) return;
    const idx = parseInt(card.dataset.index, 10);

    const favBtn = e.target.closest('.gallery-favorite');
    if (favBtn) {
      const itemData = state.items[idx];
      itemData.liked = !itemData.liked;
      favBtn.classList.toggle('active', itemData.liked);
      favBtn.textContent = itemData.liked ? '\u2665' : '\u2661';
      favBtn.setAttribute('aria-label', itemData.liked ? 'Remove from favorites' : 'Add to favorites');
      saveFavorites(state.items.filter((i) => i.liked).map((i) => i.index));
      return;
    }

    const shareBtn = e.target.closest('.gallery-share');
    if (shareBtn) {
      const itemData = state.items[idx];
      const shareData = {
        title: itemData.title,
        text: itemData.description,
        url: window.location.href,
      };
      if (navigator.share) {
        navigator.share(shareData).catch(() => { /* user cancelled */ });
      } else if (navigator.clipboard) {
        navigator.clipboard.writeText(window.location.href).then(() => {
          shareBtn.textContent = '\u2713';
          setTimeout(() => { shareBtn.textContent = '\u2197'; }, 2000);
        }).catch(() => { /* clipboard unavailable */ });
      }
      return;
    }

    const filteredIdx = state.filtered.findIndex((i) => i.index === idx);
    if (filteredIdx >= 0) openLightbox(state, filteredIdx);
  });

  const loadMoreBtn = state.block.querySelector('.gallery-load-more button');
  if (loadMoreBtn) {
    loadMoreBtn.addEventListener('click', () => {
      state.visible = Math.min(state.visible + ITEMS_PER_PAGE, state.filtered.length);
      renderGrid(state);
    });
  }

  const sentinel = state.block.querySelector('.gallery-sentinel');
  if (sentinel && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting && state.visible < state.filtered.length) {
          state.visible = Math.min(state.visible + ITEMS_PER_PAGE, state.filtered.length);
          renderGrid(state);
        }
      });
    }, { rootMargin: '200px' });
    observer.observe(sentinel);
  }
}

export default function decorate(block) {
  const items = parseItems(block);
  const allTags = extractTags(items);
  const defaultCols = getDefaultColumns();

  const state = {
    block,
    items,
    filtered: [...items],
    visible: Math.min(ITEMS_PER_PAGE, items.length),
    activeTags: [],
    searchQuery: '',
    viewMode: 'grid',
    columns: defaultCols,
    sortBy: 'default',
    lightbox: { open: false, index: 0, zoom: 1 },
    slideshow: { active: false, interval: null },
    grid: null,
    lightboxEl: null,
  };

  block.textContent = '';

  const toolbar = createToolbar(state, allTags);
  block.append(toolbar);

  const grid = document.createElement('div');
  grid.className = 'gallery-grid';
  state.grid = grid;
  block.append(grid);

  const loadMore = document.createElement('div');
  loadMore.className = 'gallery-load-more';
  const loadMoreBtn = document.createElement('button');
  loadMoreBtn.textContent = 'Load More';
  const countSpan = document.createElement('span');
  countSpan.className = 'gallery-count';
  loadMore.append(loadMoreBtn, countSpan);
  block.append(loadMore);

  const sentinel = document.createElement('div');
  sentinel.className = 'gallery-sentinel';
  block.append(sentinel);

  const lightbox = createLightbox(state);
  state.lightboxEl = lightbox;
  block.append(lightbox);

  renderGrid(state);
  setupEventDelegation(state);
}
