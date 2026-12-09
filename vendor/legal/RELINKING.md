# GOLDLEXX TOOLS — исходники и повторная компоновка / source and recombination

Для libheif/libde265 применяется путь LGPLv3 §4(d)(0), а не утверждение, что достаточно подменить WASM в кеше. Разрешены изменение библиотечной части, обратная разработка для отладки этих изменений и повторная компоновка/запуск совместимого приложения. Это разрешение не заменяет и не ограничивает собственные права LGPL/GPL. Исходники проекта общедоступны; архив именно раздаваемой сборки содержит TypeScript, конфигурацию, lockfile, скрипты, ресурсы и принятый QPDF. В лицензиях отдельных компонентов могут действовать дополнительные условия.

For libheif/libde265 we provide a source-based recombination route under LGPLv3 §4(d)(0), not a claim that replacing a cached WASM is sufficient. Recipients may modify the library portions, reverse engineer the combined work for debugging such modifications, recombine the application with a compatible modified library and run their own build. This permission does not limit any rights under LGPL/GPL. The release-specific application archive includes source, configuration, lockfile, build scripts and resources. Other third-party terms remain applicable.

## 1. HEIF library build / Сборка HEIF

Exact native inputs:
- libheif 1.23.7: https://github.com/strukturag/libheif/tree/12a259a5882dd99d45ec5fc77e296a3b620d1e2e
- libde265 1.0.15: release archive and tag commit 17bb8d9fcea62db8cdeb0fc7ef8d15dbd19a22e4.
- libheif-emscripten recipe 6feffc96aca757a4aa2c10a0770ae5b98667cb14 (v1.23.7); .github/workflows/emscripten.yml, dist-prep.sh, libheif submodule.
- Emscripten 3.1.61 (67fa4c16496b157a7fc3377afd69ee0445e8a6e3), Ubuntu 22.04, Node 24, TypeScript 5. SDK install/activation: https://github.com/emscripten-core/emsdk ; https://emscripten.org/docs/getting_started/downloads.html
- JS packaging libheif-js 1.23.7 (58e826020e6d52021d9351427a4c037cbc554212), scripts/install.js and package.json (the upstream revision does not track a lockfile; packaging tool resolution is not bit-for-bit pinned).

Extract the recipe archive and the libheif source archive. Place the libheif tree in the recipe directory as libheif/ (the Git archive does not expand submodules). Modify the source as desired. Install the upstream toolchain per the pinned workflow; use the provided libde265 release tarball in the native build directory instead of refetching it. Use the WASM matrix steps in that workflow, including the sed substitutions for USE_WASM=1, USE_UNSAFE_EVAL=0 and USE_TYPESCRIPT=1, then dist-prep.sh wasm. The native recipe defaults to libde265 static linkage; AOM/WebCodecs/uncompressed/OpenJPEG are not enabled. The exact upstream build recipe is the authority for flags, directories and tools. Keep the WASM and generated JavaScript glue from the same native build. Preserve source/patches and license notices if redistributing the modified library.

Разархивируйте рецепт и исходники libheif, разместите libheif/ в каталоге рецепта. Установите SDK по зафиксированному workflow, используйте предоставленный tar.gz libde265, измените исходники и выполните шаги WASM-матрицы, включая указанные подстановки и dist-prep.sh. JS-обвязку и WASM нужно брать из одной сборки.

## 2. Package and recombine / Упаковка и повторная компоновка

Extract the libheif-js packaging source. Run npm install --ignore-scripts in that packaging tree (it has no tracked lockfile), then node scripts/install.js /absolute/path/to/libheif.tar.gz, where the archive contains libheif-wasm/ and libheif/ in the layout expected by the pinned packaging script (see recipe workflow release steps). Alternatively use the generated interface-compatible JS, WASM and declarations directly. The shipped app imports libheif-js/libheif-wasm/libheif.js and libheif.wasm?url from src/core/heif.ts.

Extract the GOLDLEXX application source archive; use Node 24, run npm ci --ignore-scripts. Copy your matching libheif.js, libheif.wasm and, if changed, libheif.d.ts over the corresponding files in node_modules/libheif-js/libheif-wasm/. Do not run npm ci again after the replacement. If the interface has changed, adapt src/core/heif.ts in your own copy. Then run:
    IMAGE_TOOLS_BASE=/ npm run build
    npm run preview -- --host 127.0.0.1
Open the local preview URL shown by Vite, then /heic-to-jpg/. Convert a known HEIC sample (qa/fixtures/sample.heic) and verify the resulting image. For a subpath build use IMAGE_TOOLS_BASE=/image-tools/ consistently in build and preview. Use a fresh browser profile or close old local tabs and allow the new service worker to activate; no signature or vendor approval is required for your own build. The build recalculates hashed asset URLs and Service Worker integrity values. Do not disable integrity checks in the distributed site. Do not redistribute a modified build with the original component hash/provenance claims; update notices and corresponding source accordingly.

В распакованном проекте выполните npm ci --ignore-scripts, замените согласованные JS/WASM/типизацию в node_modules/libheif-js/libheif-wasm/, затем npm run build и npm run preview. Проверяйте модифицированную сборку на собственном локальном origin, а не изменением кеша опубликованного сайта. Пересборка обновляет хеши ресурсов автоматически. При распространении изменённой версии обновите сведения о происхождении и предоставьте её соответствующие исходники.

## 3. Liberation Sans 1.07.4 / Шрифты

PDF.js v6.5.438 identifies the four LiberationSans TTFs as the unmodified upstream 1.07.4 release (external/standard_fonts/README.md). Their license is GPLv2 with the Liberation font exception, not the OFL license of Liberation 2.x.
The source archive is fonts-liberation_1.07.4.orig.tar.gz from Debian's source package (SFD sources, not the TTF binary tarball). Extract it, retain COPYING, License.txt and AUTHORS, follow its README/Makefile with FontForge to regenerate the fonts. Keep glyph order compatible if replacing files in PDF.js; the PDF.js README documents width tables/per-glyph factors that would need regeneration for different fonts.
Source information: https://github.com/liberationfonts/liberation-1.7-fonts ; https://packages.debian.org/source/bullseye/fonts-liberation .
The distributed fonts remain unchanged. The exception for document embedding does not waive the source obligation for distributing TTF files.

## 4. Limits / Ограничения

Exact upstream source revisions and source archives are supplied by the release build; archive digests are recorded in legal-sources/manifest.json. The path above is a source-based recombination procedure; independent bit-for-bit native reconstruction of libheif/AVIF and a complete native link map have not yet been established. The accepted HEVC patent risk is distinct from copyright/license obligations. No claim is made that HEVC, AV1, AVIF or other formats are free from third-party patent claims. See https://accessadvance.com/hevc-advance-patent-pool/ and https://aomedia.org/license/patent-license/ . Retain release-specific source access while distributing that release; preserve historical archives or equivalent immutable source access for older distributed releases.
