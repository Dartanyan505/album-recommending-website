import { loadAlbums } from "./firebase-client.js";

"use strict";

let stage;
let panel;
let panelTitle;
let panelContent;
let panelCloseBtn;
let albumIndex = new Map();
let lastFocused = null;

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function albumHash(album) {
  return `#/${slugify(album.artist)}/${album.slug || slugify(album.title)}`;
}

function text(tagName, value, className) {
  const el = document.createElement(tagName);
  if (className) el.className = className;
  el.textContent = value || "";
  return el;
}

function createExternalUrl(baseUrl, artist, title) {
  const q = encodeURIComponent(`${artist} ${title}`);
  return baseUrl.replace("{q}", q);
}

function cacheImage(url) {
  if (!url) return Promise.resolve();
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = url;
  if (img.decode) return img.decode().catch(() => {});
  return new Promise((resolve) => {
    img.onload = resolve;
    img.onerror = resolve;
  });
}

function setLoading(isLoading) {
  const loader = document.getElementById("loader");
  if (loader) loader.style.display = isLoading ? "flex" : "none";
}

function setStatus(message) {
  const existing = document.querySelector(".error, .empty-state");
  existing?.remove();
  if (!message) return;
  const p = document.createElement("p");
  p.className = "empty-state";
  p.setAttribute("role", "status");
  p.textContent = message;
  document.getElementById("loader")?.insertAdjacentElement("afterend", p);
}

function ensureHeaderYearNode() {
  const headerEl = panel?.querySelector("header");
  if (!headerEl) return null;

  let left = headerEl.querySelector(".head-left");
  const closeBtn = panel.querySelector("#panelClose");
  if (!left) {
    left = document.createElement("div");
    left.className = "head-left";
    left.style.display = "flex";
    left.style.flexDirection = "column";
    left.style.gap = "2px";
    headerEl.insertBefore(left, closeBtn || null);
  }

  if (panelTitle && panelTitle.parentElement !== left) {
    left.insertBefore(panelTitle, left.firstChild || null);
  }

  let meta = document.getElementById("panelMetaLine");
  if (!meta) {
    meta = document.createElement("div");
    meta.id = "panelMetaLine";
    meta.className = "meta-line";
    left.appendChild(meta);
  } else if (meta.parentElement !== left) {
    left.appendChild(meta);
  }
  return meta;
}

function closePanel() {
  if (!panel) return;
  panel.classList.remove("open");
  panel.style.transform = "";
  panel.style.transition = "";
  document.getElementById("panelOverlay")?.classList.remove("open");
  document.body.classList.remove("no-scroll");
  if (location.hash) history.replaceState(null, "", `${location.pathname}${location.search}#/`);
  lastFocused?.focus?.({ preventScroll: true });
}

function applyPanelBackground(img, panelEl) {
  try {
    if (typeof ColorThief === "undefined" || !img?.naturalWidth) return;
    const ct = new ColorThief();
    const palette = ct.getPalette(img, 6) || [];
    const base = ct.getColor(img) || [34, 34, 34];
    const [c1, c2, c3] = [palette[0] || base, palette[1] || base, palette[2] || base];
    const dim = ([r, g, b]) => {
      const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const k = luminance > 180 ? 0.75 : 0.9;
      return [Math.round(r * k), Math.round(g * k), Math.round(b * k)];
    };
    const d1 = dim(c1);
    const d2 = dim(c2);
    const d3 = dim(c3);
    panelEl.style.setProperty(
      "--panel-gradient",
      `linear-gradient(135deg, rgba(${d1[0]},${d1[1]},${d1[2]},0.95) 0%, rgba(${d2[0]},${d2[1]},${d2[2]},0.85) 60%, rgba(${d3[0]},${d3[1]},${d3[2]},0.75) 100%)`
    );
  } catch (_) {}
}

function makePlayButton(type, href, label) {
  const a = document.createElement("a");
  a.href = href;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.className = `play-button ${type}`;
  a.setAttribute("aria-label", label);
  return a;
}

function renderPanelContent(album, coverImg) {
  panelContent.replaceChildren();

  const skeleton = document.createElement("div");
  skeleton.className = "panel-skeleton";
  panelContent.append(skeleton, coverImg);
  coverImg.style.display = "none";
  coverImg.crossOrigin = "anonymous";
  coverImg.src = album.coverUrl || "";
  coverImg.alt = album.title;

  const spotifyUrl = album.spotify || createExternalUrl("https://open.spotify.com/search/{q}", album.artist, album.title);
  const ytmusicUrl = album.ytmusic || createExternalUrl("https://music.youtube.com/search?q={q}", album.artist, album.title);
  const appleUrl = album.apple || createExternalUrl("https://music.apple.com/search?term={q}", album.artist, album.title);

  const buttons = document.createElement("div");
  buttons.className = "play-buttons";
  buttons.append(
    makePlayButton("spotify", spotifyUrl, "Spotify"),
    makePlayButton("yt", ytmusicUrl, "YouTube Music"),
    makePlayButton("apple", appleUrl, "Apple Music")
  );

  const shareBtn = document.createElement("button");
  shareBtn.className = "play-button share";
  shareBtn.id = "panelShare";
  shareBtn.type = "button";
  shareBtn.title = "Paylaş";
  shareBtn.setAttribute("aria-label", "Paylaş");
  shareBtn.addEventListener("click", () => sharePanel(album));
  buttons.appendChild(shareBtn);

  panelContent.appendChild(buttons);

  if (album.desc) {
    const descTitle = text("h4", "Açıklama");
    descTitle.style.marginTop = "16px";
    panelContent.append(descTitle, text("p", album.desc));
  }

  if (album.tracks.length) {
    const ol = document.createElement("ol");
    album.tracks.forEach((track) => ol.appendChild(text("li", track)));
    panelContent.append(text("h4", "Parçalar"), ol);
  }

  const showCover = () => {
    skeleton.remove();
    coverImg.style.display = "block";
    applyPanelBackground(coverImg, panel);
  };

  if (coverImg.decode) coverImg.decode().then(showCover).catch(showCover);
  else {
    coverImg.onload = showCover;
    coverImg.onerror = showCover;
  }
}

async function sharePanel(album) {
  if (typeof html2canvas === "undefined") return;
  try {
    const canvas = await html2canvas(panel, {
      backgroundColor: "#0a0a0a",
      scale: 2,
      useCORS: true,
      scrollX: 0,
      scrollY: 0,
      onclone: (doc) => {
        doc.getElementById("panelClose")?.remove();
        doc.querySelector(".drag-handle")?.remove();
        doc.querySelector(".play-buttons")?.remove();
      }
    });
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
    if (!blob) return;
    const file = new File([blob], `${slugify(album.artist)}-${slugify(album.title)}.jpg`, { type: "image/jpeg" });
    if (navigator.canShare?.({ files: [file] })) {
      await navigator.share({ files: [file], title: `${album.artist} - ${album.title}` });
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = file.name;
    a.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    console.error("Paylaşım hatası:", err);
  }
}

function openPanelFromData(album, cardEl) {
  lastFocused = cardEl || document.activeElement;
  if (!album || !panel || !panelContent || !panelTitle) return;

  panelTitle.textContent = `${album.artist} - ${album.title}`;
  const yearNode = ensureHeaderYearNode();
  if (yearNode) yearNode.textContent = album.year ? String(album.year) : "";

  const coverImg = document.createElement("img");
  coverImg.id = "panelCover";
  coverImg.className = "album-cover";
  coverImg.loading = "lazy";
  coverImg.decoding = "async";
  renderPanelContent(album, coverImg);

  panel.classList.add("open");
  document.getElementById("panelOverlay")?.classList.add("open");
  if (window.innerWidth <= 640) document.body.classList.add("no-scroll");
  panelCloseBtn?.focus?.({ preventScroll: true });
}

function openFromHash() {
  const match = location.hash.match(/^#\/([^/]+)\/([^/]+)\/?$/);
  if (!match) {
    if (panel?.classList.contains("open")) closePanel();
    return;
  }
  const key = `#/${match[1]}/${match[2]}`;
  const album = albumIndex.get(key);
  if (!album) return;
  const card = [...document.querySelectorAll(".album")].find((el) => albumHash(el.__album) === key);
  openPanelFromData(album, card);
}

function renderAlbumCard(album) {
  const el = document.createElement("div");
  el.className = "album";
  el.dataset.artist = album.artist;
  el.dataset.title = album.title;
  el.__album = album;
  el.setAttribute("role", "button");
  el.setAttribute("tabindex", "0");
  el.setAttribute("aria-label", `${album.artist} - ${album.title} albümünü aç`);

  const img = document.createElement("img");
  img.src = album.coverUrl || "";
  img.alt = album.title;
  img.loading = "lazy";
  img.decoding = "async";
  img.width = 220;
  img.height = 220;
  img.crossOrigin = "anonymous";

  const overlay = document.createElement("div");
  overlay.className = "overlay";
  overlay.append(text("strong", album.title, "title"), text("div", album.artist, "artist"));
  el.append(img, overlay);
  return el;
}

function bindPanelBehavior() {
  panelCloseBtn?.addEventListener("click", closePanel);
  document.getElementById("panelOverlay")?.addEventListener("click", closePanel);
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && panel?.classList.contains("open")) closePanel();
  });

  if (!window.matchMedia("(max-width: 767px)").matches) return;
  let startY = 0;
  let currentY = 0;
  let dragging = false;
  const panelContentEl = document.getElementById("panelContent");
  const panelHeader = document.querySelector("#panel header");
  const dragHandle = document.querySelector(".drag-handle");
  const overlayEl = document.getElementById("panelOverlay");

  function onStart(e) {
    const target = e.target;
    const canDrag = panelHeader?.contains(target) || dragHandle?.contains(target) || panelContentEl?.scrollTop <= 0;
    if (!canDrag) return;
    dragging = true;
    startY = e.touches[0].clientY;
    currentY = startY;
    panel.style.transition = "none";
  }

  function onMove(e) {
    if (!dragging) return;
    currentY = e.touches[0].clientY;
    const deltaY = Math.max(0, currentY - startY);
    panel.style.transform = `translateY(${deltaY}px)`;
    if (overlayEl) overlayEl.style.opacity = String(Math.max(0, 1 - deltaY / 240));
  }

  function onEnd() {
    if (!dragging) return;
    dragging = false;
    const deltaY = Math.max(0, currentY - startY);
    panel.style.transition = "transform 250ms ease";
    if (deltaY > 140) closePanel();
    else {
      panel.style.transform = "";
      if (overlayEl) overlayEl.style.opacity = "";
    }
  }

  panel.addEventListener("touchstart", onStart, { passive: true });
  panel.addEventListener("touchmove", onMove, { passive: true });
  panel.addEventListener("touchend", onEnd, { passive: true });
  panel.addEventListener("touchcancel", onEnd, { passive: true });
}

function bindHero() {
  const header = document.getElementById("siteHeader");
  const arrow = header?.querySelector(".scroll-down");
  const line = header?.querySelector(".hero-line");
  arrow?.addEventListener("click", () => stage?.scrollIntoView({ behavior: "smooth", block: "start" }));
  arrow?.addEventListener("keydown", (e) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      stage?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  });
  if (!header || !arrow || !line) return;

  function tick() {
    const r = header.getBoundingClientRect();
    const t = Math.min(Math.max(0, -r.top) / Math.min(Math.max(1, r.height) * 0.6, 500), 1);
    const active = t > 0.6;
    line.classList.toggle("active", active);
    line.style.opacity = active ? "1" : "0";
    arrow.style.opacity = active ? "0" : "1";
    arrow.style.pointerEvents = active ? "none" : "auto";
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

function bindGridNavigation() {
  function cards() {
    return [...document.querySelectorAll(".album")];
  }
  function getGridCols() {
    const list = cards();
    if (list.length <= 1) return 1;
    const firstTop = list[0].offsetTop;
    return list.filter((el) => el.offsetTop === firstTop).length || 1;
  }
  document.addEventListener("keydown", (e) => {
    const focusEl = document.activeElement;
    if (!focusEl?.classList?.contains("album")) return;
    const list = cards();
    const index = list.indexOf(focusEl);
    const cols = getGridCols();
    const map = {
      ArrowRight: index + 1,
      ArrowLeft: index - 1,
      ArrowDown: index + cols,
      ArrowUp: index - cols
    };
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      focusEl.click();
      return;
    }
    if (map[e.key] !== undefined && list[map[e.key]]) {
      e.preventDefault();
      list[map[e.key]].focus();
    }
  });
}

function bindCursor() {
  if (!window.matchMedia("(pointer: fine)").matches) return;
  const cursor = document.getElementById("cursor");
  if (!cursor) return;
  document.body.classList.add("cursor-hide");
  let x = window.innerWidth / 2;
  let y = window.innerHeight / 2;
  let cx = x;
  let cy = y;
  window.addEventListener("mousemove", (e) => {
    x = e.clientX;
    y = e.clientY;
    cursor.classList.add("is-visible");
  }, { passive: true });
  document.addEventListener("mouseover", (e) => {
    if (e.target.closest("a, button, .album, [role='button']")) cursor.classList.add("is-hover");
  }, { passive: true });
  document.addEventListener("mouseout", (e) => {
    if (e.target.closest("a, button, .album, [role='button']")) cursor.classList.remove("is-hover");
  }, { passive: true });
  function loop() {
    cx += (x - cx) * 0.25;
    cy += (y - cy) * 0.25;
    cursor.style.transform = `translate3d(${cx}px, ${cy}px, 0) translate(-50%,-50%)`;
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}

async function renderAlbums() {
  setLoading(true);
  setStatus("");
  stage.replaceChildren();
  albumIndex = new Map();
  try {
    const albums = await loadAlbums();
    if (!albums.length) {
      setStatus("Henüz albüm eklenmemiş.");
      return;
    }

    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("show");
        observer.unobserve(entry.target);
      });
    }, { threshold: 0.25 });

    albums.forEach((album) => {
      albumIndex.set(albumHash(album), album);
      const card = renderAlbumCard(album);
      card.addEventListener("click", () => {
        history.pushState(null, "", albumHash(album));
        openPanelFromData(album, card);
      });
      stage.appendChild(card);
      observer.observe(card);
      cacheImage(album.coverUrl);
    });
    openFromHash();
  } catch (err) {
    console.error("Firestore albüm verisi yüklenemedi:", err);
    setStatus("Albüm listesi yüklenemedi. Firebase yapılandırmasını kontrol edin.");
  } finally {
    setLoading(false);
  }
}

async function init() {
  stage = document.getElementById("stage");
  panel = document.getElementById("panel");
  panelTitle = document.getElementById("panelTitle");
  panelContent = document.getElementById("panelContent");
  panelCloseBtn = document.getElementById("panelClose");
  stage?.classList.add("grid-mode");

  bindHero();
  bindPanelBehavior();
  bindGridNavigation();
  bindCursor();
  window.addEventListener("hashchange", openFromHash, { passive: true });
  await renderAlbums();
}

window.addEventListener("DOMContentLoaded", init);

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").catch(console.error);
  });
}
