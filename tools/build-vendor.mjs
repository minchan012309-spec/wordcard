// 외부 라이브러리를 vendor/ 에 한 파일씩 묶는다. (npm run vendor)
// 앱 코드는 빌드 없이 그대로 배포되고, 이 스크립트는 라이브러리 버전을 올릴 때만 실행한다.
import { build } from 'esbuild';
import { cp, mkdir, readFile, writeFile } from 'node:fs/promises';

const entries = {
  firebase: `
    export { initializeApp } from 'firebase/app';
    export {
      getAuth, connectAuthEmulator, onAuthStateChanged, signOut,
      GoogleAuthProvider, signInWithPopup, signInWithCredential,
    } from 'firebase/auth';
    export {
      getFirestore, connectFirestoreEmulator, collection, doc, getDocs, query,
      where, orderBy, runTransaction, serverTimestamp, Timestamp,
    } from 'firebase/firestore/lite';
  `,
  excel: `
    export { default as readExcel } from 'read-excel-file/universal-single-thread';
    export { default as writeExcel } from 'write-excel-file/universal-single-thread';
  `,
};

await Promise.all(Object.entries(entries).map(([name, contents]) => build({
  stdin: { contents, resolveDir: process.cwd() },
  outfile: `vendor/${name}.js`,
  bundle: true,
  minify: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2020',
  legalComments: 'eof',
  logLevel: 'info',
})));

// ── AI 목소리(vendor/voice) ── 설정에서 켠 사람만 내려받는다. 모델 본체(약 63MB)는 js/voice-worker.js가 npm 저장소에서 받는다.
const out = 'vendor/voice/';
await mkdir(out, { recursive: true });
await build({
  stdin: { contents: "export { createG2P, Lexicon } from './node_modules/misaki-js/src/g2p.js'; export { createBart } from './node_modules/misaki-js/src/bart.js';", resolveDir: process.cwd() },
  outfile: `${out}g2p.js`, bundle: true, minify: true, format: 'esm', target: 'es2022', legalComments: 'eof', logLevel: 'info',
});
const ort = 'node_modules/onnxruntime-web/dist/';
await cp(`${ort}ort.wasm.min.mjs`, `${out}ort.js`);
await cp(`${ort}ort-wasm-simd-threaded.mjs`, `${out}ort-wasm-simd-threaded.js`);
await cp(`${ort}ort-wasm-simd-threaded.wasm`, `${out}ort-wasm-simd-threaded.wasm`);
for (const f of ['us_gold.json', 'us_silver.json']) await writeFile(out + f, JSON.stringify(JSON.parse(await readFile(`node_modules/misaki-js/data/${f}`))));
for (const f of ['bart-us.json', 'bart-us.bin']) await cp(`node_modules/misaki-js/data/${f}`, out + f);
// 목소리 파일은 글자 수마다 한 줄(256칸)씩이다. 단어와 짧은 문장만 읽으므로 앞의 128줄만 쓴다.
for (const v of ['af_heart', 'am_michael', 'af_sarah', 'am_fenrir']) await writeFile(`${out}${v}.bin`, (await readFile(`node_modules/kokoro-js/voices/${v}.bin`)).subarray(0, 128 * 256 * 4));
await writeFile(`${out}NOTICE.txt`, `AI 목소리에 쓰는 것들
- Kokoro-82M (hexgrad), Apache-2.0: 모델과 목소리 파일. https://huggingface.co/hexgrad/Kokoro-82M
- misaki (hexgrad), misaki-js (Crealika), Apache-2.0: 영어 발음 사전과 규칙. https://github.com/CrealikaCom/misaki-js
- ONNX Runtime Web (Microsoft), MIT: https://github.com/microsoft/onnxruntime
Apache-2.0 전문: https://www.apache.org/licenses/LICENSE-2.0
목소리 파일은 앞의 128줄만 남기고 줄였다.
`);
