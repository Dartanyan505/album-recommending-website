import { callAdminFunction } from "./firebase-client.js";

const TOKEN_KEY = "albumAdminToken";
const form = document.getElementById("albumForm");
const loginPanel = document.getElementById("loginPanel");
const adminPanel = document.getElementById("adminPanel");
const adminAlbums = document.getElementById("adminAlbums");
const loginMessage = document.getElementById("loginMessage");
const formMessage = document.getElementById("formMessage");

function token() {
  return localStorage.getItem(TOKEN_KEY) || "";
}

function setMessage(el, message, isError = false) {
  el.textContent = message || "";
  el.classList.toggle("error", Boolean(isError));
}

function value(id) {
  return document.getElementById(id).value.trim();
}

function fillForm(album = {}) {
  document.getElementById("albumId").value = album.id || "";
  document.getElementById("artist").value = album.artist || "";
  document.getElementById("title").value = album.title || "";
  document.getElementById("year").value = album.year || "";
  document.getElementById("order").value = album.order ?? 0;
  document.getElementById("desc").value = album.desc || "";
  document.getElementById("tracks").value = Array.isArray(album.tracks) ? album.tracks.join("\n") : "";
  document.getElementById("spotify").value = album.spotify || "";
  document.getElementById("ytmusic").value = album.ytmusic || "";
  document.getElementById("apple").value = album.apple || "";
  document.getElementById("coverFile").value = "";
}

function readCoverFile() {
  const file = document.getElementById("coverFile").files[0];
  if (!file) return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve({
      name: file.name,
      type: file.type || "application/octet-stream",
      dataUrl: reader.result
    });
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function formPayload() {
  return {
    id: value("albumId"),
    artist: value("artist"),
    title: value("title"),
    year: value("year"),
    order: Number(value("order") || 0),
    desc: value("desc"),
    tracks: value("tracks").split(/\r?\n/).map((line) => line.trim()).filter(Boolean),
    spotify: value("spotify"),
    ytmusic: value("ytmusic"),
    apple: value("apple")
  };
}

function renderAlbums(albums) {
  adminAlbums.replaceChildren();
  if (!albums.length) {
    adminAlbums.textContent = "Henüz albüm yok.";
    return;
  }
  albums.forEach((album) => {
    const row = document.createElement("div");
    row.className = "admin-row";

    const img = document.createElement("img");
    img.src = album.coverUrl || "";
    img.alt = album.title || "";

    const info = document.createElement("div");
    const title = document.createElement("strong");
    title.textContent = `${album.artist || ""} - ${album.title || ""}`;
    const meta = document.createElement("span");
    meta.textContent = `Sıra: ${album.order ?? 0} ${album.year ? `· ${album.year}` : ""}`;
    info.append(title, meta);

    const actions = document.createElement("div");
    actions.className = "admin-actions";
    const edit = document.createElement("button");
    edit.className = "admin-button secondary";
    edit.type = "button";
    edit.textContent = "Düzenle";
    edit.addEventListener("click", () => fillForm(album));
    const remove = document.createElement("button");
    remove.className = "admin-button danger";
    remove.type = "button";
    remove.textContent = "Sil";
    remove.addEventListener("click", () => deleteAlbum(album.id));
    actions.append(edit, remove);

    row.append(img, info, actions);
    adminAlbums.appendChild(row);
  });
}

async function loadAdminAlbums() {
  setMessage(formMessage, "Yükleniyor...");
  try {
    const data = await callAdminFunction("listAdminAlbums", { token: token() });
    renderAlbums(data.albums || []);
    setMessage(formMessage, "");
  } catch (err) {
    setMessage(formMessage, err.message || "Albümler yüklenemedi.", true);
  }
}

async function deleteAlbum(id) {
  if (!id || !confirm("Bu albüm silinsin mi?")) return;
  setMessage(formMessage, "Siliniyor...");
  try {
    await callAdminFunction("deleteAlbum", { token: token(), id });
    fillForm();
    await loadAdminAlbums();
    setMessage(formMessage, "Albüm silindi.");
  } catch (err) {
    setMessage(formMessage, err.message || "Silinemedi.", true);
  }
}

document.getElementById("loginForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  setMessage(loginMessage, "Giriş yapılıyor...");
  try {
    const data = await callAdminFunction("adminLogin", {
      password: document.getElementById("adminPassword").value
    });
    localStorage.setItem(TOKEN_KEY, data.token);
    loginPanel.classList.add("hidden");
    adminPanel.classList.remove("hidden");
    await loadAdminAlbums();
    setMessage(loginMessage, "");
  } catch (err) {
    setMessage(loginMessage, err.message || "Giriş başarısız.", true);
  }
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const payload = formPayload();
  const cover = await readCoverFile();
  if (cover) payload.cover = cover;
  const fn = payload.id ? "updateAlbum" : "createAlbum";
  setMessage(formMessage, "Kaydediliyor...");
  try {
    await callAdminFunction(fn, { token: token(), album: payload });
    fillForm();
    await loadAdminAlbums();
    setMessage(formMessage, "Kaydedildi.");
  } catch (err) {
    setMessage(formMessage, err.message || "Kaydedilemedi.", true);
  }
});

document.getElementById("resetForm").addEventListener("click", () => fillForm());
document.getElementById("refreshAlbums").addEventListener("click", loadAdminAlbums);

if (token()) {
  loginPanel.classList.add("hidden");
  adminPanel.classList.remove("hidden");
  loadAdminAlbums();
}
