import { cp, mkdir } from "node:fs/promises";

await mkdir(new URL("../dist-electron/", import.meta.url), { recursive: true });
await cp(new URL("../main.cjs", import.meta.url), new URL("../dist-electron/main.cjs", import.meta.url));
await cp(new URL("../preload.cjs", import.meta.url), new URL("../dist-electron/preload.cjs", import.meta.url));
