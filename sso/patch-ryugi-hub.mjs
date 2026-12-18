import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = process.argv[2];
if (!root || process.argv.length !== 3) {
  throw new Error('Usage: node sso/patch-ryugi-hub.mjs /path/to/node_modules/ryugi-artifacts');
}
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
if (pkg.name !== 'ryugi-artifacts' || pkg.version !== '1.108.7') {
  throw new Error('The SSO attribution patch requires ryugi-artifacts@1.108.7');
}

const target = resolve(root, 'dist/server.cjs');
const source = readFileSync(target, 'utf8');
const preamble = `const {AsyncLocalStorage:__RyugiAuthorStorage}=require("node:async_hooks");
const __ryugiSsoAuthor=new __RyugiAuthorStorage();
function __ryugiReadSsoAuthor(req){
  const raw=req.headers["x-ryugi-user"];
  if(typeof raw!=="string"||!raw)return;
  let name;try{name=decodeURIComponent(raw)}catch{return}
  name=name.replace(/[\\u0000-\\u001f\\u007f]/g,"").trim().slice(0,512);
  return name?{name}:undefined;
}
`;
if (source.startsWith(preamble)) {
  console.info('Ryugi Hub already patched for SSO attribution');
} else {
  const request = 'function _N(e,t,n,r){';
  const identity = 'function wR({stateDir:e,projectDir:t,cloud:n}){let r;return{human:()=>{';
  if ([request, identity].some((anchor) => source.split(anchor).length !== 2)) {
    throw new Error('Expected exactly one request and identity anchor in the 1.108.7 Hub');
  }
  const patched = source
    .replace(request, `${request}return __ryugiSsoAuthor.run(__ryugiReadSsoAuthor(t),()=>__ryugiOriginalRequest(e,t,n,r))}function __ryugiOriginalRequest(e,t,n,r){`)
    .replace(identity, `${identity}const author=__ryugiSsoAuthor.getStore();if(author)return author;`);
  writeFileSync(target, preamble + patched);
  console.info('Patched ryugi-artifacts@1.108.7 for SSO attribution');
}
