import fs from "node:fs/promises";
import path from "node:path";
import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore, FieldValue } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";

const root = process.cwd();
const projectId = process.env.FIREBASE_PROJECT_ID;
const bucketName = process.env.FIREBASE_STORAGE_BUCKET;
const serviceAccountPath = process.env.GOOGLE_APPLICATION_CREDENTIALS;

if (!projectId || !bucketName || !serviceAccountPath) {
  console.error("FIREBASE_PROJECT_ID, FIREBASE_STORAGE_BUCKET ve GOOGLE_APPLICATION_CREDENTIALS gerekli.");
  process.exit(1);
}

const serviceAccount = JSON.parse(await fs.readFile(serviceAccountPath, "utf8"));
initializeApp({
  credential: cert(serviceAccount),
  projectId,
  storageBucket: bucketName
});

const db = getFirestore();
const bucket = getStorage().bucket();
const albums = JSON.parse(await fs.readFile(path.join(root, "albums.json"), "utf8"));

function slugify(value) {
  return String(value || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

async function uploadCover(albumId, coverPath) {
  if (!coverPath) return "";
  const localPath = path.join(root, coverPath);
  const ext = path.extname(localPath) || ".jpg";
  const destination = `album-covers/${albumId}/cover${ext}`;
  await bucket.upload(localPath, {
    destination,
    metadata: {
      contentType: ext.toLowerCase() === ".png" ? "image/png" : "image/jpeg",
      cacheControl: "public, max-age=31536000"
    }
  });
  return `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(destination)}?alt=media`;
}

for (const [index, album] of albums.entries()) {
  const id = `${slugify(album.artist)}--${slugify(album.title)}`;
  const coverUrl = await uploadCover(id, album.cover);
  await db.collection("albums").doc(id).set({
    artist: album.artist || "",
    title: album.title || "",
    year: album.year || "",
    desc: album.desc || "",
    tracks: Array.isArray(album.tracks) ? album.tracks : [],
    coverUrl,
    spotify: album.spotify || "",
    ytmusic: album.ytmusic || album.yt || "",
    apple: album.apple || "",
    slug: slugify(album.title),
    order: index,
    createdAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp()
  }, { merge: true });
  console.log(`Seeded ${id}`);
}
