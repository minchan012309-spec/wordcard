// AI 목소리(Kokoro-82M)를 이 기기 안에서 만든다. 단어는 어디에도 보내지 않는다.
// 모델은 처음 한 번 npm 저장소에서 받아 기기에 저장하고, 나머지 파일은 vendor/voice에 있다.
import * as ort from '../vendor/voice/ort.js';
import { createG2P, createBart, Lexicon } from '../vendor/voice/g2p.js';

const HOME = new URL('../vendor/voice/', import.meta.url);
const CACHE = 'ai-voice-1';
const MODEL = new URL('./ai-voice/model.onnx', new URL('../', import.meta.url)).href;
const SOURCE = { url: 'https://registry.npmjs.org/kokoro-q8-shards/-/kokoro-q8-shards-1.0.0.tgz', packed: 63021534, part: 17825792, size: 92361116,
  sha256: 'fbae9257e1e05ffc727e951ef9b9c98418e6d79f1c9b6b13bd59f5c9028a1478' };
// 모델이 읽는 발음 기호의 번호 (Kokoro config.json의 vocab)
const VOCAB = {
  ";": 1, ":": 2, ",": 3, ".": 4, "!": 5, "?": 6, "—": 9, "…": 10, "\"": 11, "(": 12, ")": 13, "“": 14, "”": 15, " ": 16, "̃": 17, "ʣ": 18, "ʥ": 19,
  "ʦ": 20, "ʨ": 21, "ᵝ": 22, "ꭧ": 23, "A": 24, "I": 25, "O": 31, "Q": 33, "S": 35, "T": 36, "W": 39, "Y": 41, "ᵊ": 42, "a": 43, "b": 44, "c": 45,
  "d": 46, "e": 47, "f": 48, "h": 50, "i": 51, "j": 52, "k": 53, "l": 54, "m": 55, "n": 56, "o": 57, "p": 58, "q": 59, "r": 60, "s": 61, "t": 62,
  "u": 63, "v": 64, "w": 65, "x": 66, "y": 67, "z": 68, "ɑ": 69, "ɐ": 70, "ɒ": 71, "æ": 72, "β": 75, "ɔ": 76, "ɕ": 77, "ç": 78, "ɖ": 80, "ð": 81,
  "ʤ": 82, "ə": 83, "ɚ": 85, "ɛ": 86, "ɜ": 87, "ɟ": 90, "ɡ": 92, "ɥ": 99, "ɨ": 101, "ɪ": 102, "ʝ": 103, "ɯ": 110, "ɰ": 111, "ŋ": 112, "ɳ": 113,
  "ɲ": 114, "ɴ": 115, "ø": 116, "ɸ": 118, "θ": 119, "œ": 120, "ɹ": 123, "ɾ": 125, "ɻ": 126, "ʁ": 128, "ɽ": 129, "ʂ": 130, "ʃ": 131, "ʈ": 132, "ʧ": 133,
  "ʊ": 135, "ʋ": 136, "ʌ": 138, "ɣ": 139, "ɤ": 140, "χ": 142, "ʎ": 143, "ʒ": 147, "ʔ": 148, "ˈ": 156, "ˌ": 157, "ː": 158, "ʰ": 162, "ʲ": 164, "↓": 169,
  "→": 171, "↗": 172, "↘": 173, "ᵻ": 177,
};
const TAG = { 명: 'NN', 동: 'VB', 형: 'JJ', 부: 'RB', 전: 'IN', 접: 'CC', 대: 'PRP', 감: 'UH', 숙: 'VB' };
const SMALL = { to: 'TO', a: 'DT', an: 'DT', the: 'DT', and: 'CC', or: 'CC' };
const PREP = /^(of|in|on|for|with|at|by|from|up|out|off|into|as|about|over|down|away)$/i;

ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = { mjs: new URL('ort-wasm-simd-threaded.js', HOME).href, wasm: new URL('ort-wasm-simd-threaded.wasm', HOME).href };

async function file(name) {
  const res = await fetch(new URL(name, HOME));
  if (!res.ok) throw new Error(`${name} ${res.status}`);
  return res;
}
const once = (make) => { let p = null; return () => (p ||= make().catch((e) => { p = null; throw e; })); };

// ── 내려받기 ── 압축을 풀면서 여섯 조각을 제자리에 채우고, 원본과 같은지 지문으로 확인한다.
async function install() {
  const model = new Uint8Array(SOURCE.size);
  const res = await fetch(SOURCE.url);
  if (!res.ok || !res.body) throw new Error(`model ${res.status}`);
  let got = 0;
  const count = new TransformStream({ transform(chunk, out) { got += chunk.length; postMessage({ progress: Math.min(0.99, got / SOURCE.packed) }); out.enqueue(chunk); } });
  const reader = res.body.pipeThrough(count).pipeThrough(new DecompressionStream('gzip')).getReader();
  const head = new Uint8Array(512);
  let filled = 0;    // 머리표에서 읽은 만큼
  let left = 0;      // 지금 파일에서 남은 만큼
  let skip = 0;      // 512칸 단위로 맞추려고 건너뛸 만큼
  let at = -1;       // 모델에서 채울 자리. -1이면 필요 없는 파일
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    for (let i = 0; i < value.length;) {
      const rest = value.length - i;
      if (left) {
        const n = Math.min(left, rest);
        if (at >= 0) { model.set(value.subarray(i, i + n), at); at += n; }
        left -= n;
        i += n;
      } else if (skip) {
        const n = Math.min(skip, rest);
        skip -= n;
        i += n;
      } else {
        const n = Math.min(512 - filled, rest);
        head.set(value.subarray(i, i + n), filled);
        filled += n;
        i += n;
        if (filled < 512) continue;
        filled = 0;
        const text = (from, to) => new TextDecoder().decode(head.subarray(from, to)).split('\0')[0].trim();
        left = parseInt(text(124, 136), 8) || 0;
        skip = (512 - (left % 512)) % 512;
        const part = /kokoro-q8\.part(\d)\.bin$/.exec(text(0, 100));
        at = part ? Number(part[1]) * SOURCE.part : -1;
        if (at + left > SOURCE.size) throw new Error('model size');
      }
    }
  }
  const sum = [...new Uint8Array(await crypto.subtle.digest('SHA-256', model))].map((b) => b.toString(16).padStart(2, '0')).join('');
  if (sum !== SOURCE.sha256) throw new Error('model checksum');
  await (await caches.open(CACHE)).put(MODEL, new Response(model));
  // 인터넷이 없어도 나오게 나머지 파일도 미리 받아 둔다.
  await Promise.all(['ort-wasm-simd-threaded.js', 'ort-wasm-simd-threaded.wasm', 'us_gold.json', 'us_silver.json', 'bart-us.json', 'bart-us.bin', 'af_heart.bin', 'am_michael.bin', 'af_sarah.bin', 'am_fenrir.bin']
    .map(async (n) => { await (await file(n)).arrayBuffer(); }));
}

// ── 글자 → 발음 기호 ──
const lexicon = once(async () => {
  const [gold, silver] = await Promise.all(['us_gold.json', 'us_silver.json'].map(async (n) => (await file(n)).json()));
  return new Lexicon({ gold, silver, british: false });
});
const speller = once(async () => {
  const [manifest, weights] = await Promise.all([(await file('bart-us.json')).json(), (await file('bart-us.bin')).arrayBuffer()]);
  return createBart(manifest, new Float32Array(weights));
});
/** 품사를 알려 주면 record(명사)와 record(동사)를 다르게 읽는다. */
async function phonemes(text, pos) {
  const words = text.split(/\s+/).filter(Boolean);
  const tokens = words.map((w, i) => ({
    text: w, whitespace: i < words.length - 1 ? ' ' : '',
    tag: (words.length > 1 && (SMALL[w.toLowerCase()] || (PREP.test(w) && 'IN'))) || TAG[pos] || 'NN',
  }));
  let unknown = false;
  const lex = await lexicon();
  const first = createG2P({ lexicon: lex, fallback: () => { unknown = true; return ''; } })(tokens).phonemes;
  // 사전에 없는 단어만 철자를 보고 발음을 짐작한다.
  return unknown ? createG2P({ lexicon: lex, fallback: await speller() })(tokens).phonemes : first;
}

// ── 발음 기호 → 소리 ──
const session = once(async () => {
  const hit = await (await caches.open(CACHE)).match(MODEL);
  if (!hit) throw new Error('no model');
  return ort.InferenceSession.create(await hit.arrayBuffer(), { executionProviders: ['wasm'] });
});
const voices = new Map();
async function voice(name) {
  if (!voices.has(name)) voices.set(name, new Float32Array(await (await file(`${name}.bin`)).arrayBuffer()));
  return voices.get(name);
}
async function say({ text, pos, name }) {
  const [run, style, ps] = await Promise.all([session(), voice(name), phonemes(text, pos)]);
  const ids = [...`${ps}.`].map((c) => VOCAB[c]).filter((n) => n !== undefined).slice(0, 126);
  if (ids.length < 2) throw new Error('nothing to say');
  const out = await run.run({
    input_ids: new ort.Tensor('int64', BigInt64Array.from([0, ...ids, 0].map(BigInt)), [1, ids.length + 2]),
    style: new ort.Tensor('float32', style.slice(ids.length * 256, (ids.length + 1) * 256), [1, 256]),
    speed: new ort.Tensor('float32', [0.95], [1]),
  });
  return wav(out.waveform.data);
}
/** 앞뒤의 빈 소리를 잘라 내고 크기를 고르게 맞춰 16비트 WAV로 만든다. */
function wav(data, rate = 24000) {
  let peak = 0;
  for (const x of data) peak = Math.max(peak, Math.abs(x));
  if (!peak) throw new Error('silent');
  let a = 0;
  let z = data.length - 1;
  while (a < z && Math.abs(data[a]) < peak * 0.02) a++;
  while (z > a && Math.abs(data[z]) < peak * 0.02) z--;
  a = Math.max(0, a - rate * 0.04);
  z = Math.min(data.length, z + rate * 0.1);
  const n = Math.floor(z - a);
  const buf = new DataView(new ArrayBuffer(44 + n * 2));
  const put = (at, s) => [...s].forEach((c, i) => buf.setUint8(at + i, c.charCodeAt(0)));
  put(0, 'RIFF'); buf.setUint32(4, 36 + n * 2, true); put(8, 'WAVEfmt '); buf.setUint32(16, 16, true);
  buf.setUint16(20, 1, true); buf.setUint16(22, 1, true); buf.setUint32(24, rate, true); buf.setUint32(28, rate * 2, true);
  buf.setUint16(32, 2, true); buf.setUint16(34, 16, true); put(36, 'data'); buf.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) buf.setInt16(44 + i * 2, (data[Math.floor(a) + i] / peak) * 0.85 * 32767, true);
  return buf.buffer;
}

addEventListener('message', async ({ data }) => {
  try {
    if (data.install) await install();
    if (data.warm) await Promise.all([session(), lexicon()]);
    if (!data.text) { postMessage({}); return; }
    const sound = await say(data);
    postMessage({ sound }, [sound]);
  } catch (err) {
    postMessage({ error: String(err?.message || err) });
  }
});
