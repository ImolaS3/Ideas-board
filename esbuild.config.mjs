import esbuild from "esbuild";
await esbuild.build({
  entryPoints: ["src/main.ts"], bundle: true, format: "cjs", target: "es2020",
  external: ["obsidian", "electron", "@codemirror/*"], outfile: "dist/main.js", logLevel: "info", sourcemap: false,
});
