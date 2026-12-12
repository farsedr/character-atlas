import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const {version, build} = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
assert.equal(version, '1.2.0', '桌面发行版本固定为 1.2');
assert.equal(build.extraMetadata.version, '1.2');
assert.equal(build.extraMetadata.shortVersionWindows, '1.2');
assert.equal(build.buildVersion, '1.2');
assert.equal(build.buildNumber, '0');
assert.equal(build.productName, '拾光图鉴');
for (const target of [build.nsis, build.portable]) {
  assert.equal(target.artifactName, '拾光图鉴.exe');
}
