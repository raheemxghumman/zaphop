// Builds release/ZapHop.apk. Needs the Android SDK and Java 21 or newer.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const java = (home) => {
  const v = home && spawnSync(path.join(home, 'bin/java'), ['-version'], { encoding: 'utf8' }).stderr?.match(/version "(\d+)/);
  return v && Number(v[1]) >= 21 ? home : null;
};
const JAVA_HOME = java(process.env.JAVA_HOME) ?? java('C:/Program Files/Android/Android Studio/jbr') ?? java('/Applications/Android Studio.app/Contents/jbr/Contents/Home');
if (!JAVA_HOME) throw new Error('Java 21 or newer is needed. Android Studio includes one.');
const win = process.platform === 'win32';
execFileSync(win ? '.\\gradlew.bat' : './gradlew', [':app:assembleRelease', '-q', '--console=plain'], { cwd: 'android', stdio: 'inherit', shell: win, env: { ...process.env, JAVA_HOME } });
fs.mkdirSync('release', { recursive: true });
fs.copyFileSync('android/app/build/outputs/apk/release/app-release.apk', 'release/ZapHop.apk');
console.log('release/ZapHop.apk', (fs.statSync('release/ZapHop.apk').size / 1e6).toFixed(1), 'MB');
