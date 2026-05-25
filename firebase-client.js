import { initializeApp } from "https://www.gstatic.com/firebasejs/12.7.0/firebase-app.js";
import {
  collection,
  getDocs,
  getFirestore,
  orderBy,
  query
} from "https://www.gstatic.com/firebasejs/12.7.0/firebase-firestore.js";
import {
  getFunctions,
  httpsCallable
} from "https://www.gstatic.com/firebasejs/12.7.0/firebase-functions.js";
import { firebaseConfig, firebaseRegion } from "./firebase-config.js";

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const functions = getFunctions(app, firebaseRegion);

export async function loadAlbums() {
  const snap = await getDocs(query(collection(db, "albums"), orderBy("order", "asc")));
  return snap.docs.map((doc) => normalizeAlbum({ id: doc.id, ...doc.data() }));
}

export function callAdminFunction(name, payload = {}) {
  return httpsCallable(functions, name)(payload).then((result) => result.data);
}

function normalizeAlbum(album) {
  return {
    id: album.id || "",
    artist: album.artist || "",
    title: album.title || "",
    year: album.year || "",
    desc: album.desc || "",
    tracks: Array.isArray(album.tracks) ? album.tracks : [],
    coverUrl: album.coverUrl || album.cover || "",
    spotify: album.spotify || "",
    ytmusic: album.ytmusic || album.yt || "",
    apple: album.apple || "",
    slug: album.slug || "",
    order: Number.isFinite(album.order) ? album.order : 0
  };
}
