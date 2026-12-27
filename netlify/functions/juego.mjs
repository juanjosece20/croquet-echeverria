import { getStore } from "@netlify/blobs";
import { createHash } from "node:crypto";

// Una sola partida. Anota un celular a la vez; los demás solo miran.
const LIBERA = 3 * 3600e3; // tras 3 horas sin cambios, otro celular puede tomar el marcador
const hash = (s) => createHash("sha256").update(s).digest("hex");
const valido = (d) =>
  d && Array.isArray(d.p) && d.p.length <= 30 && Number.isInteger(d.h) && d.h >= 0 && d.h < 11 && Number.isFinite(d.t) &&
  d.p.every((p) => typeof p?.n === "string" && p.n.length <= 24 && Array.isArray(p.s) && p.s.length === 11 &&
    p.s.every((g) => g === null || (Number.isInteger(g) && g > 0 && g < 8)));

const juegos = (g) => Array.isArray(g) && g.length <= 60 && g.every((j) => Number.isFinite(j?.d) && Array.isArray(j.r) && j.r.length <= 30 &&
  j.r.every((o) => typeof o?.n === "string" && o.n.length <= 24 && Number.isFinite(o.v)));

export default async (req) => {
  const store = getStore({ name: "cricket", consistency: "strong" });
  const llave = req.headers.get("x-llave") || "";
  if (!/^[a-f0-9]{32}$/.test(llave)) return Response.json({ error: "llave" }, { status: 400 });
  const yo = hash(llave);
  const a = (await store.get("actual", { type: "json" })) || { d: null, quien: null, visto: 0 };
  const libre = !a.quien || Date.now() - a.visto > LIBERA;
  const responder = (x) =>
    Response.json({ d: x.d, yo: x.quien === yo, libre: !x.quien || Date.now() - x.visto > LIBERA }, { headers: { "cache-control": "no-store" } });

  if (req.method === "GET") return responder(a);

  const texto = await req.text();
  if (texto.length > 120000) return Response.json({ error: "tamaño" }, { status: 413 });
  let b;
  try { b = JSON.parse(texto); } catch { return Response.json({ error: "json" }, { status: 400 }); }
  if (a.quien !== yo && !(b?.accion === "tomar" && libre)) return Response.json({ error: "ocupado" }, { status: 403 });
  if (b.accion === "tomar") { a.quien = yo; a.visto = Date.now(); }
  else if (b.accion === "soltar") a.quien = null;
  else if (valido(b.d)) { a.d = { p: b.d.p.map(({ n, s }) => ({ n, s })), h: b.d.h, t: b.d.t,
    g: juegos(b.d.g) ? b.d.g.map((j) => ({ d: j.d, r: j.r.map(({ n, v }) => ({ n, v })) })) : a.d?.g || [] }; a.visto = Date.now(); }
  else return Response.json({ error: "datos" }, { status: 400 });
  await store.setJSON("actual", a);
  return responder(a);
};

export const config = { path: "/api/juego", method: ["GET", "POST"] };
