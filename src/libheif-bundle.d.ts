declare module 'libheif-js/libheif-wasm/libheif.js' {
  import type { MainModule } from 'libheif-js/libheif-wasm/libheif.d.ts';

  export interface HeifDecodedImage {
    get_width(): number;
    get_height(): number;
    is_primary(): boolean;
    has_alpha?(): boolean;
    display(imageData: ImageData, callback: (displayData: ImageData | null) => void): void;
    free(): void;
  }

  export interface HeifDecoderInstance {
    decoder: ReturnType<MainModule['heif_context_alloc']> | undefined;
    decode(data: Uint8Array): HeifDecodedImage[];
  }

  export type LibheifInstance = MainModule & {
    HeifDecoder: new () => HeifDecoderInstance;
  };

  export default function libheifFactory(options?: {
    wasmBinary?: Uint8Array | ArrayBuffer;
    locateFile?: (path: string, prefix: string) => string;
  }): LibheifInstance;
}

declare module 'libheif-js/libheif-wasm/libheif.wasm?url' {
  const url: string;
  export default url;
}
