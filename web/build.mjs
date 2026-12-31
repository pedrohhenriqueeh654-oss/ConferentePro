import { readdir, readFile, writeFile, mkdir, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import path from "node:path";
const root=path.dirname(fileURLToPath(import.meta.url)),src=path.join(root,"src"),dist=path.join(root,"dist");
const files=(await readdir(src)).sort(),hash=createHash("sha256");
for(const name of files){hash.update(name);hash.update(await readFile(path.join(src,name)));}
const version=hash.digest("hex").slice(0,10);
await rm(dist,{recursive:true,force:true});await mkdir(dist,{recursive:true});
for(const name of files){let data=await readFile(path.join(src,name));if(/\.(html|js|webmanifest|css)$/.test(name))data=Buffer.from(data.toString("utf8").replaceAll("__VERSION__",version));await writeFile(path.join(dist,name),data);}
console.log("Conferente Pro web • "+version+" • "+files.length+" arquivos");
