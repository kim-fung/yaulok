// Downloads the CC0 scans, skies and models from polyhaven.com, and the open fonts, that bake.ts turns into the files in public/scans
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { dirname } from "node:path";

const SCANS = ["asphalt_04", "square_concrete_pavers", "painted_plaster_wall", "rectangular_facade_tiles", "concrete_wall_006", "worn_shutter", "leafy_grass"];
const SKIES = ["industrial_sunset_02_puresky", "evening_road_01_puresky", "overcast_soil_puresky"];
const PLACES = ["cobblestone_street_night", "festival_island_dusk", "venice_dawn_1"];
const MODELS = ["exterior_aircon_unit", "island_tree_01", "island_tree_02", "island_tree_03"];
const FONTS = { brush: "yujiboku/YujiBoku-Regular", fat: "pottaone/PottaOne-Regular", bold: "reggaeone/ReggaeOne-Regular", heavy: "delagothicone/DelaGothicOne-Regular", thin: "mplusrounded1c/MPLUSRounded1c-Light", round: "mplusrounded1c/MPLUSRounded1c-ExtraBold", antique: "zenantique/ZenAntique-Regular", kai: "lxgwwenkaitc/LXGWWenKaiTC-Bold", script: "lobster/Lobster-Regular", narrow: "bebasneue/BebasNeue-Regular" };

const root = new URL("./source/", import.meta.url), out = new URL("../public/scans/", import.meta.url);
const files = async (id) => (await fetch(`https://api.polyhaven.com/files/${id}`)).json();
async function save(url, path) {
  const file = new URL(path, root);
  await mkdir(dirname(file.pathname.slice(1)), { recursive: true });
  await writeFile(file, Buffer.from(await (await fetch(url)).arrayBuffer()));
}

if (process.argv.includes("--fetch")) await Promise.all([
  ...SCANS.map(async (id) => { const f = await files(id); await Promise.all([["Diffuse", "c"], ["nor_gl", "n"], ["Rough", "r"]].map(([kind, end]) => save(f[kind]["1k"].jpg.url, `${id}_${end}.jpg`))); }),
  ...SKIES.map(async (id) => save((await files(id)).hdri["4k"].hdr.url, `${id}.hdr`)),
  ...PLACES.map(async (id) => save((await files(id)).hdri["1k"].hdr.url, `${id}.hdr`)),
  ...MODELS.map(async (id) => { const { gltf } = (await files(id)).gltf["1k"]; await Promise.all([save(gltf.url, `${id}/${id}.gltf`), ...Object.entries(gltf.include).map(([path, x]) => save(x.url, `${id}/${path}`))]); }),
  ...Object.entries(FONTS).map(([name, path]) => save(`https://raw.githubusercontent.com/google/fonts/main/ofl/${path}.ttf`, `fonts/${name}.ttf`)),
]);

// Then open /tools/bake.html on the dev server while this is running, and it saves whatever that page sends
await mkdir(new URL("small/", out), { recursive: true });
createServer(async (request, response) => {
  response.setHeader("Access-Control-Allow-Origin", "*");
  response.setHeader("Access-Control-Allow-Headers", "*");
  const name = request.url.slice(1);
  if (request.method === "POST" && /^((small\/)?[\w-]+\.webp|(relief|signs)\.json)$/.test(name)) {
    const parts = [];
    for await (const part of request) parts.push(part);
    await writeFile(new URL(name, name.endsWith("json") ? new URL("../src/", import.meta.url) : out), Buffer.concat(parts));
    console.log(name, Math.round(Buffer.concat(parts).length / 1024) + " KB");
  }
  response.end();
}).listen(5899, "127.0.0.1", () => console.log("Ready"));
