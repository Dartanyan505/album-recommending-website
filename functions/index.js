const crypto = require("node:crypto");
const admin = require("firebase-admin");
const { HttpsError, onCall } = require("firebase-functions/v2/https");
const { defineSecret } = require("firebase-functions/params");

admin.initializeApp();

const db = admin.firestore();
const bucket = admin.storage().bucket();
const ADMIN_PASSWORD = defineSecret("ADMIN_PASSWORD");
const SESSION_SECRET = defineSecret("SESSION_SECRET");
const SESSION_TTL_MS = 1000 * 60 * 60 * 8;
const functionOptions = {
  region: "europe-west1",
  secrets: [ADMIN_PASSWORD, SESSION_SECRET]
};

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto
    .createHmac("sha256", SESSION_SECRET.value())
    .update(body)
    .digest("base64url");
  return `${body}.${signature}`;
}

function verifyToken(token) {
  if (!token || typeof token !== "string" || !token.includes(".")) {
    throw new HttpsError("unauthenticated", "Admin oturumu gerekli.");
  }
  const [body, signature] = token.split(".");
  const expected = crypto
    .createHmac("sha256", SESSION_SECRET.value())
    .update(body)
    .digest("base64url");
  if (signature.length !== expected.length) {
    throw new HttpsError("unauthenticated", "Admin oturumu geçersiz.");
  }
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
    throw new HttpsError("unauthenticated", "Admin oturumu geçersiz.");
  }
  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch (_) {
    throw new HttpsError("unauthenticated", "Admin oturumu okunamadı.");
  }
  if (!payload.exp || Date.now() > payload.exp) {
    throw new HttpsError("unauthenticated", "Admin oturumu süresi doldu.");
  }
  return payload;
}

function requireAdmin(data) {
  return verifyToken(data?.token);
}

function cleanAlbum(input) {
  const album = input || {};
  const artist = String(album.artist || "").trim();
  const title = String(album.title || "").trim();
  if (!artist || !title) {
    throw new HttpsError("invalid-argument", "Sanatçı ve albüm adı gerekli.");
  }
  return {
    artist,
    title,
    year: String(album.year || "").trim(),
    desc: String(album.desc || "").trim(),
    tracks: Array.isArray(album.tracks) ? album.tracks.map((t) => String(t).trim()).filter(Boolean) : [],
    spotify: String(album.spotify || "").trim(),
    ytmusic: String(album.ytmusic || "").trim(),
    apple: String(album.apple || "").trim(),
    slug: slugify(title),
    order: Number.isFinite(Number(album.order)) ? Number(album.order) : 0
  };
}

async function uploadCover(albumId, cover) {
  if (!cover?.dataUrl) return null;
  const match = String(cover.dataUrl).match(/^data:([^;]+);base64,(.+)$/);
  if (!match) throw new HttpsError("invalid-argument", "Kapak görseli geçersiz.");
  const contentType = match[1];
  if (!contentType.startsWith("image/")) {
    throw new HttpsError("invalid-argument", "Kapak dosyası görsel olmalı.");
  }
  const ext = contentType.split("/")[1]?.replace("jpeg", "jpg") || "jpg";
  const path = `album-covers/${albumId}/cover.${ext}`;
  const file = bucket.file(path);
  await file.save(Buffer.from(match[2], "base64"), {
    metadata: {
      contentType,
      cacheControl: "public, max-age=31536000"
    },
    resumable: false
  });
  return `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(path)}?alt=media`;
}

async function albumList() {
  const snap = await db.collection("albums").orderBy("order", "asc").get();
  return snap.docs.map((doc) => ({ id: doc.id, ...doc.data() }));
}

exports.adminLogin = onCall(functionOptions, async (request) => {
  const password = String(request.data?.password || "");
  const configuredPassword = ADMIN_PASSWORD.value();
  const ok = password.length === configuredPassword.length &&
    crypto.timingSafeEqual(Buffer.from(password), Buffer.from(configuredPassword));
  if (!ok) throw new HttpsError("permission-denied", "Şifre hatalı.");
  return {
    token: sign({ role: "admin", iat: Date.now(), exp: Date.now() + SESSION_TTL_MS })
  };
});

exports.listAdminAlbums = onCall(functionOptions, async (request) => {
  requireAdmin(request.data);
  return { albums: await albumList() };
});

exports.createAlbum = onCall(functionOptions, async (request) => {
  requireAdmin(request.data);
  const album = cleanAlbum(request.data?.album);
  const ref = db.collection("albums").doc(`${slugify(album.artist)}--${album.slug}`);
  const now = admin.firestore.FieldValue.serverTimestamp();
  const coverUrl = await uploadCover(ref.id, request.data?.album?.cover);
  await ref.set({
    ...album,
    coverUrl: coverUrl || "",
    createdAt: now,
    updatedAt: now
  }, { merge: false });
  return { id: ref.id };
});

exports.updateAlbum = onCall(functionOptions, async (request) => {
  requireAdmin(request.data);
  const id = String(request.data?.album?.id || "").trim();
  if (!id) throw new HttpsError("invalid-argument", "Albüm id gerekli.");
  const album = cleanAlbum(request.data?.album);
  const ref = db.collection("albums").doc(id);
  const current = await ref.get();
  if (!current.exists) throw new HttpsError("not-found", "Albüm bulunamadı.");
  const coverUrl = await uploadCover(id, request.data?.album?.cover);
  await ref.set({
    ...album,
    ...(coverUrl ? { coverUrl } : {}),
    updatedAt: admin.firestore.FieldValue.serverTimestamp()
  }, { merge: true });
  return { id };
});

exports.deleteAlbum = onCall(functionOptions, async (request) => {
  requireAdmin(request.data);
  const id = String(request.data?.id || "").trim();
  if (!id) throw new HttpsError("invalid-argument", "Albüm id gerekli.");
  await db.collection("albums").doc(id).delete();
  await bucket.deleteFiles({ prefix: `album-covers/${id}/` }).catch(() => {});
  return { id };
});

exports.reorderAlbums = onCall(functionOptions, async (request) => {
  requireAdmin(request.data);
  const orders = Array.isArray(request.data?.orders) ? request.data.orders : [];
  const batch = db.batch();
  orders.forEach((item) => {
    if (!item?.id) return;
    batch.update(db.collection("albums").doc(String(item.id)), {
      order: Number(item.order) || 0,
      updatedAt: admin.firestore.FieldValue.serverTimestamp()
    });
  });
  await batch.commit();
  return { updated: orders.length };
});
