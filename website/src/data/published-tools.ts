
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

interface Tool {
  slug:string; title:string; publicUrl:string; status:string; keywords:string;
  menuGroup:string; menuHint:string; aliases:string; featured?:number;
}

// Read the same trusted, browser-format registry used by the directory.
const registry = { realEstateTools: [] as Tool[] };
runInNewContext(readFileSync('public/assets/tool-registry.js','utf8'), {window:registry});
export const tools = registry.realEstateTools.filter(t => t.status === 'published');
