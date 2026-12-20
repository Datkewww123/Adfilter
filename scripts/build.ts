import * as esbuild from 'esbuild';
import fs from 'node:fs/promises';
import { compileFilterWorkspace } from './filterCompiler';
import { transformManifest, type Target } from './transformManifest';

async function build() {
  const args = process.argv.slice(2);
  const dev = args.includes('--dev');
  const targetArg = args.find((a) => a.startsWith('--target='));
  const target: Target = (targetArg ? targetArg.split('=')[1] : 'chromium') as Target;

  const out = dev ? `dist/${target}-dev` : `dist/${target}`;
  await fs.mkdir(out, { recursive: true });

  // 0. Biên dịch bộ lọc chuẩn ABP/uBO -> DNR JSON + Cosmetic/Scriptlet index
  const filterSummary = await compileFilterWorkspace(process.cwd());
  console.log(
    `🧩 Compiled filters -> global: ${filterSummary.globalRulesCount}, vietnam: ${filterSummary.vietnamRulesCount}, redirects: ${filterSummary.redirectRulesCount}`
  );

  // 1. Biên dịch TypeScript
  await esbuild.build({
    entryPoints: {
      background: 'src/background/index.ts',
      content: 'src/content/index.ts',
      popup: 'src/popup/popup.ts',
      options: 'src/options/options.ts',
      defuser: 'src/stealth/defuser.ts',
      universalDefuser: 'src/stealth/universalDefuser.ts',
      universalContent: 'src/content/universalContent.ts',
    },
    bundle: true,
    outdir: out,
    format: 'esm',
    target: 'es2022',
    sourcemap: dev,
    legalComments: 'none',
    define: { __E2E__: String(dev), __DEV__: String(dev) },
  });

  // 2. Chuyển đổi và ghi Manifest theo target
  const pkg = JSON.parse(await fs.readFile('package.json', 'utf8'));
  const baseManifest = JSON.parse(await fs.readFile('src/manifest.json', 'utf8'));

  const finalManifest = transformManifest(baseManifest, {
    target,
    dev,
    version: pkg.version ?? '0.1.0',
  });

  await fs.writeFile(`${out}/manifest.json`, JSON.stringify(finalManifest, null, 2));

  // 3. Sao chép tài nguyên tĩnh
  await fs.copyFile('src/stealth/cosmetic.css', `${out}/cosmetic.css`);
  await fs.copyFile('src/popup/popup.html', `${out}/popup.html`);
  await fs.copyFile('src/options/options.html', `${out}/options.html`);

  const rulesSrc = 'src/rules';
  const rulesDest = `${out}/rules`;
  try {
    await fs.cp(rulesSrc, rulesDest, { recursive: true });
  } catch {
    // rules dir optional
  }

  const resourcesSrc = 'src/resources';
  const resourcesDest = `${out}/resources`;
  try {
    await fs.cp(resourcesSrc, resourcesDest, { recursive: true });
  } catch {
    // resources dir optional
  }

  const iconsSrc = 'src/icons';
  const iconsDest = `${out}/icons`;
  try {
    await fs.cp(iconsSrc, iconsDest, { recursive: true });
  } catch {
    // icons dir optional
  }

  if (!dev) {
    for (const entry of await fs.readdir(out)) {
      if (entry.endsWith('.map')) {
        await fs.unlink(`${out}/${entry}`);
      } else if (entry.endsWith('.js')) {
        const jsPath = `${out}/${entry}`;
        const rawJs = await fs.readFile(jsPath, 'utf8');
        // Xóa dòng ghi chú đường dẫn nội bộ của esbuild (// src/...) nhưng giữ nguyên 100% mã nguồn dễ đọc (không obfuscate)
        const cleanedJs = rawJs.replace(/^\s*\/\/\s*src\/[^\r\n]*\r?\n/gm, '');
        await fs.writeFile(jsPath, cleanedJs, 'utf8');
      }
    }
  }

  // Nếu là Chromium bản chính thức, đồng bộ ra dist/ gốc
  if (!dev && target === 'chromium') {
    await fs.cp(out, 'dist', { recursive: true });
    console.log('✅ Mirrored build to dist/');
  }

  console.log(`✅ Build completed -> ${out}/`);
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});