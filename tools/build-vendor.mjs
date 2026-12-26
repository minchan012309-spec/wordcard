// 외부 라이브러리를 vendor/ 에 한 파일씩 묶는다. (npm run vendor)
// 앱 코드는 빌드 없이 그대로 배포되고, 이 스크립트는 라이브러리 버전을 올릴 때만 실행한다.
import { build } from 'esbuild';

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
