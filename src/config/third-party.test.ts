import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  BUILD_ONLY_DEPENDENCIES,
  CLIENT_DEPENDENCIES,
  SHIPPED_TOOLING,
  declaredPackages,
  licenceComments,
  noticesText,
  packageOfModule,
} from './third-party';

const root = fileURLToPath(new URL('../../', import.meta.url));
const read = (path: string) => readFileSync(`${root}${path}`, 'utf8').replace(/\r\n/g, '\n').trim();
const manifest = JSON.parse(read('package.json')) as { dependencies: Record<string, string> };
const text = noticesText(root);

describe('third-party notices', () => {
  it('classifies every runtime dependency, so a new one cannot be left out unnoticed', () => {
    const known = new Set<string>([...CLIENT_DEPENDENCIES, ...SHIPPED_TOOLING, ...BUILD_ONLY_DEPENDENCIES]);
    expect(Object.keys(manifest.dependencies).filter((name) => !known.has(name))).toEqual([]);
  });

  it('lists the client dependencies with everything they depend on, and the shipped tooling', () => {
    const names = declaredPackages(root).map((pkg) => pkg.name);
    for (const name of [
      ...CLIENT_DEPENDENCIES,
      ...SHIPPED_TOOLING,
      '@pdf-lib/standard-fonts',
      '@pdf-lib/upng',
      '@preact/signals-core',
      'pako',
      'tslib',
    ]) {
      expect(names).toContain(name);
    }
    for (const pkg of declaredPackages(root)) expect(text).toContain(`${pkg.name} ${pkg.version}`);
  });

  it('copies the licence files as they are', () => {
    for (const file of [
      'node_modules/preact/LICENSE',
      'node_modules/@preact/signals/LICENSE',
      'node_modules/pdf-lib/LICENSE.md',
      'node_modules/pako/LICENSE',
      'src/assets/fonts/OFL.txt',
      'src/assets/fonts/atkinson-hyperlegible/OFL.txt',
      'src/assets/fonts-pdf/geist/OFL.txt',
      'src/assets/fonts-pdf/atkinson-hyperlegible/OFL.txt',
    ]) {
      expect(text, file).toContain(read(file));
    }
    expect(text).toContain('Lucide (lucide.dev, ISC licence');
    // The permission text itself, from the pinned package the icons were copied from.
    expect(text).toContain(read('node_modules/lucide-static/LICENSE'));
  });

  it('takes the icons’ licence from the version of lucide-static they were copied from', () => {
    const { devDependencies } = JSON.parse(read('package.json')) as { devDependencies: Record<string, string> };
    expect(read('src/components/ui/Icon.tsx')).toContain(`lucide-static ${devDependencies['lucide-static']})`);
  });

  it('says so when a package ships no licence file', () => {
    expect(text).toMatch(/@pdf-lib\/fontkit 1\.1\.1\nDeclared licence: MIT\nAuthor: [^\n]+\nThis package ships no licence file\./);
  });

  it('copies the notices written inside bundled source files, under their package', () => {
    const modules = ['pdf-lib/es/core/streams/FlateStream.js', '@pdf-lib/fontkit/dist/fontkit.es.js', 'pako/lib/zlib/deflate.js'];
    const bundled = noticesText(root, modules.map((id) => `${root}node_modules/${id}`));
    expect(bundled).toContain('Copyright 1996-2003 Glyph & Cog, LLC');
    expect(bundled).toContain('Copyright Joyent, Inc. and other Node contributors.');
    expect(bundled).toContain('Jean-loup Gailly and Mark Adler');
    // The notices name Apache 2.0, so its text comes with them.
    expect(bundled).toContain('TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION');
  });

  it('adds any other package found in the client bundle', () => {
    expect(noticesText(root, [`${root}node_modules/picocolors/picocolors.js`])).toContain('picocolors 1.');
    expect(text).not.toContain('picocolors');
  });

  it('finds the package of a module id', () => {
    expect(packageOfModule('/x/node_modules/pdf-lib/node_modules/tslib/tslib.es6.js')).toEqual({
      name: 'tslib',
      dir: '/x/node_modules/pdf-lib/node_modules/tslib',
    });
    expect(packageOfModule('\0C:\\x\\node_modules\\@preact\\signals\\dist\\a.js?v=1')?.name).toBe('@preact/signals');
    expect(packageOfModule('\0vite/preload-helper.js')?.name).toBe('vite');
    expect(packageOfModule('\0rolldown/runtime.js')?.name).toBe('rolldown');
    expect(packageOfModule('/x/src/lib/kdp/data.ts')).toBeNull();
  });

  it('takes only comments that carry a notice', () => {
    const source = ['/* a note */', 'const a = "/* copyright */";', '  // Copyright (c) A', '  // more', 'x();', "/** The font's copyright information */", '/*! MIT License */'].join('\n');
    expect(licenceComments(source)).toEqual(['  // Copyright (c) A\n  // more', '/*! MIT License */']);
  });
});
