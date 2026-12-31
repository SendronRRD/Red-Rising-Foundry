import fs from "node:fs";
const strip = f => fs.readFileSync(f, "utf8").replace(/^export /gm, "").replace(/^import .*$/gm, "");
const js = strip("red-rising-5e/scripts/fx-draw.mjs") + "\n" + strip("red-rising-5e/scripts/fx-sound.mjs");
fs.writeFileSync("effects-preview.html", fs.readFileSync("src/preview.html", "utf8").replace("/*CODE*/", () => js));
