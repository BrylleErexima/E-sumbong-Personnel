import {mkdir,readFile,writeFile,copyFile} from 'node:fs/promises';
await mkdir('dist/server',{recursive:true});await mkdir('dist/.openai',{recursive:true});
let source=await readFile('worker/index.js','utf8');
source=source.replace('/*FIRESTORE*/',await readFile('worker/firestore.js','utf8'));
const html=await readFile('public/index.html','utf8'),css=await readFile('public/style.css','utf8'),js=await readFile('public/app.js','utf8');
source=source.replace('/*ASSETS*/',`const assets=${JSON.stringify({'/':html,'/style.css':css,'/app.js':js})};`);
await writeFile('dist/server/index.js',source);await copyFile('.openai/hosting.json','dist/.openai/hosting.json');
console.log('Built personnel app');
