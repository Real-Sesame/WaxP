// 웹 파일을 www/ 로 복사 (앱 안에 넣을 파일)
import { mkdirSync, copyFileSync, rmSync } from 'node:fs';
const files = ['index.html', 'style.css', 'app.js', 'manifest.json', 'icon.svg'];
rmSync('www', { recursive: true, force: true });
mkdirSync('www', { recursive: true });
for (const f of files) copyFileSync(f, `www/${f}`);
console.log('www/ 준비 완료:', files.join(', '));
