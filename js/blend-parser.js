/**
 * blend-parser.js — Client-Side Blender File Parser
 * Extracts the embedded thumbnail from .blend files entirely in the browser.
 */

export async function extractBlendThumbnail(file) {
  // Read first 2 bytes to check for gzip compression
  const headerBuf = await file.slice(0, 2).arrayBuffer();
  const header = new Uint8Array(headerBuf);
  let arrayBuffer;

  // Check for gzip signature (0x1F 0x8B)
  if (header[0] === 0x1f && header[1] === 0x8b) {
    try {
      // Use native DecompressionStream API available in modern browsers
      const ds = new DecompressionStream('gzip');
      const decompressedStream = file.stream().pipeThrough(ds);
      const response = new Response(decompressedStream);
      arrayBuffer = await response.arrayBuffer();
    } catch (err) {
      throw new Error('Error al descomprimir archivo .blend. El formato puede no estar soportado en este navegador.');
    }
  } else if (header[0] === 0x28 && header[1] === 0xb5) {
      // ZSTD compression (newer Blender versions default to this)
      // Browsers do not natively support ZSTD decompression via DecompressionStream yet.
      throw new Error('El archivo .blend usa compresión ZSTD, que aún no es soportada nativamente por los navegadores. Por favor, guarda el archivo en Blender sin compresión o usando compresión GZIP.');
  } else {
    // Uncompressed
    arrayBuffer = await file.arrayBuffer();
  }

  // Check minimum size for header
  if (arrayBuffer.byteLength < 12) {
      throw new Error('Archivo demasiado pequeño o inválido.');
  }

  // Parse Blender header
  const dv = new DataView(arrayBuffer);
  const magicBytes = new Uint8Array(arrayBuffer, 0, 7);
  const magic = String.fromCharCode(...magicBytes);
  
  if (magic !== 'BLENDER') {
    throw new Error('No es un archivo .blend válido.');
  }

  // Pointer size: '_' = 4 bytes (32-bit), '-' = 8 bytes (64-bit)
  const pointerSizeStr = String.fromCharCode(dv.getUint8(7));
  const pointerSize = pointerSizeStr === '-' ? 8 : 4;
  
  // Endianness: 'v' = little-endian, 'V' = big-endian
  const endiannessStr = String.fromCharCode(dv.getUint8(8));
  const isLittleEndian = endiannessStr === 'v';

  // BHead structure size depends on pointer size
  // code(4) + len(4) + old_ptr(pointerSize) + sdna_nr(4) + nr(4)
  const bheadSize = 4 + 4 + pointerSize + 4 + 4;

  let offset = 12; // Skip 12-byte global file header

  // Iterate over blocks to find 'TEST'
  while (offset + bheadSize <= arrayBuffer.byteLength) {
    const codeBytes = new Uint8Array(arrayBuffer, offset, 4);
    const code = String.fromCharCode(...codeBytes);
    const blockLen = dv.getUint32(offset + 4, isLittleEndian);

    if (code === 'TEST') {
      // Thumbnail block found
      const dataStart = offset + bheadSize;
      
      const width = dv.getInt32(dataStart, isLittleEndian);
      const height = dv.getInt32(dataStart + 4, isLittleEndian);
      
      if (width <= 0 || height <= 0 || width > 4096 || height > 4096) {
        throw new Error('Dimensiones de vista previa (thumbnail) inválidas.');
      }

      const expectedDataLen = 8 + (width * height * 4);
      if (dataStart + expectedDataLen > arrayBuffer.byteLength) {
          throw new Error('Datos de vista previa incompletos o corruptos.');
      }

      // Read RGBA data
      const rgbaData = new Uint8ClampedArray(arrayBuffer, dataStart + 8, width * height * 4);
      
      // Blender stores images bottom-up. We need to draw and flip vertically.
      const imgData = new ImageData(rgbaData, width, height);
      
      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = width;
      tempCanvas.height = height;
      const tempCtx = tempCanvas.getContext('2d');
      tempCtx.putImageData(imgData, 0, 0);

      // Final canvas to flip image
      const finalCanvas = document.createElement('canvas');
      finalCanvas.width = width;
      finalCanvas.height = height;
      const ctx = finalCanvas.getContext('2d');
      
      ctx.translate(0, height);
      ctx.scale(1, -1);
      ctx.drawImage(tempCanvas, 0, 0);

      // Return Base64 URL
      return finalCanvas.toDataURL('image/png');
    }

    if (code === 'ENDB') break; // End of file blocks

    // Move to next block
    offset += bheadSize + blockLen;
  }

  throw new Error('El archivo .blend no contiene una vista previa. Asegúrate de tener activa la opción "Save Preview Images" en Blender (File > Defaults > Save Startup File).');
}
