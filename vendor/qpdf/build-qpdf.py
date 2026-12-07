"""Build with a pinned, activated Emscripten SDK. See README.md."""
from pathlib import Path
import os, shutil, subprocess, sys

sdk, qpdf, zlib, build, out, cmake, ninja = map(lambda value:Path(value).resolve(),sys.argv[1:])
em=sdk/'upstream'/'emscripten'
llvm=sdk/'upstream'/'bin'
prefix=build/'zlib-install'
sysroot=em/'cache'/'sysroot'
os.environ.update(EMSDK=str(sdk),SOURCE_DATE_EPOCH='1796479163',EMCC_CORES='4')
os.environ['PATH']=os.pathsep.join(map(str,[sdk,em,llvm,Path(sys.executable).parent]))+os.pathsep+os.environ['PATH']
toolchain=em/'cmake'/'Modules'/'Platform'/'Emscripten.cmake'
def command(*args):
    print('>',*[str(a) for a in args],flush=True)
    subprocess.run(args,check=True)
def configure(source, directory, *flags):
    command(cmake,'-S',source,'-B',directory,'-G','Ninja',f'-DCMAKE_MAKE_PROGRAM={ninja}',
            f'-DCMAKE_TOOLCHAIN_FILE={toolchain}','-DCMAKE_BUILD_TYPE=Release',*flags)

command(sys.executable,em/'embuilder.py','build','libjpeg')
zb=build/'zlib-build'
configure(zlib,zb,f'-DCMAKE_INSTALL_PREFIX={prefix}','-DCMAKE_INSTALL_LIBDIR=lib',
          '-DZLIB_BUILD_TESTING=OFF','-DZLIB_BUILD_SHARED=OFF')
command(cmake,'--build',zb,'--target','install','--parallel','4')
archives=list((prefix/'lib').glob('libz*.a'))
assert len(archives)==1,archives
qb=build/'qpdf-build'
configure(qpdf,qb,
  '-DCMAKE_CXX_FLAGS=-fexceptions',
  '-DCMAKE_EXE_LINKER_FLAGS=-fexceptions -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=worker -sINVOKE_RUN=0 -sEXPORTED_RUNTIME_METHODS=callMain,FS,HEAPU8 -sALLOW_MEMORY_GROWTH=1 -sINITIAL_MEMORY=33554432 -sMAXIMUM_MEMORY=268435456 -sSTACK_SIZE=5242880',
  '-DBUILD_SHARED_LIBS=OFF','-DBUILD_STATIC_LIBS=ON','-DBUILD_DOC=OFF','-DUSE_IMPLICIT_CRYPTO=OFF',
  '-DREQUIRE_CRYPTO_NATIVE=ON','-DDEFAULT_CRYPTO=native','-DUSE_INSECURE_RANDOM=OFF','-DSKIP_OS_SECURE_RANDOM=OFF',
  f'-DZLIB_H_PATH={prefix/"include"}',f'-DZLIB_LIB_PATH={archives[0]}',
  f'-DLIBJPEG_H_PATH={sysroot/"include"}',f'-DLIBJPEG_LIB_PATH={sysroot/"lib"/"wasm32-emscripten"/"libjpeg.a"}')
command(cmake,'--build',qb,'--target','qpdf','--parallel','6')
out.mkdir(parents=True,exist_ok=True)
shutil.copyfile(qb/'qpdf'/'qpdf.js',out/'qpdf.mjs')
shutil.copyfile(qb/'qpdf'/'qpdf.wasm',out/'qpdf.wasm')

