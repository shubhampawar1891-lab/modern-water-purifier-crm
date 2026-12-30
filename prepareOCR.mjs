import {mkdir,copyFile} from 'node:fs/promises';
const dest='public/ocr';
await mkdir(dest,{recursive:true});
const files=[
 ['tesseract.js/dist/worker.min.js','worker.min.js'],
 ['tesseract.js/dist/worker.min.js.LICENSE.txt','worker.min.js.LICENSE.txt'],
 ['tesseract.js-core/tesseract-core-lstm.wasm.js','tesseract-core-lstm.wasm.js'],
 ['tesseract.js-core/tesseract-core-simd-lstm.wasm.js','tesseract-core-simd-lstm.wasm.js'],
 ['tesseract.js-core/LICENSE','core-LICENSE.txt'],
 ['@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz','eng.traineddata.gz']
];
for(const [src,target] of files)await copyFile('node_modules/'+src,dest+'/'+target);
