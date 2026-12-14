/**
 * Images sent to the MCP client so that the model can look at the photos:
 * a reduced preview of one photo, or a contact sheet of many photos at once.
 * Both are JPEG, small enough to keep the conversation light.
 */
import sharp from 'sharp';

/** Background of the contact sheet and of letterboxed tiles. */
const SHEET_BACKGROUND = '#1c1c1c';

/** Space between two tiles of a contact sheet, in pixels. */
const SHEET_GAP = 6;

/** A photo to show on a contact sheet. */
export interface SheetItem {
  id: number;
  path: string;
}

/** Where each photo landed on a contact sheet. */
export interface SheetCell {
  /** Position on the sheet, from 1, left to right then top to bottom. */
  position: number;
  id: number;
  /** Whether the file could be read. */
  readable: boolean;
}

/**
 * Renders a reduced copy of a photo, oriented and in sRGB.
 *
 * @param file Path of the photo.
 * @param size Longest edge, in pixels.
 * @returns A JPEG image.
 */
export async function renderPreview(file: string, size: number): Promise<Buffer> {
  return sharp(file, { failOn: 'none' })
    .rotate()
    .resize(size, size, { fit: 'inside', withoutEnlargement: true })
    .toColourspace('srgb')
    .jpeg({ quality: 80, mozjpeg: true })
    .toBuffer();
}

/**
 * Renders a grid of thumbnails, each labelled with the id of its photo.
 * An unreadable file gives a grey tile, so that positions stay aligned.
 *
 * @param items Photos to show, in order.
 * @param options Number of columns and size of a tile, in pixels.
 * @returns The JPEG sheet and the position of each photo.
 */
export async function renderContactSheet(
  items: readonly SheetItem[],
  options: { columns: number; tile: number },
): Promise<{ image: Buffer; cells: SheetCell[] }> {
  const { tile } = options;
  const columns = Math.max(1, Math.min(options.columns, items.length || 1));
  const rows = Math.max(1, Math.ceil(items.length / columns));

  const tiles = await Promise.all(
    items.map(async (item) => {
      try {
        const image = await sharp(item.path, { failOn: 'none' })
          .rotate()
          .resize(tile, tile, { fit: 'contain', background: SHEET_BACKGROUND })
          .toColourspace('srgb')
          .flatten({ background: SHEET_BACKGROUND })
          .composite([{ input: label(`#${item.id}`, tile), gravity: 'northwest' }])
          .jpeg({ quality: 85 })
          .toBuffer();
        return { image, readable: true };
      } catch {
        const image = await sharp({
          create: { width: tile, height: tile, channels: 3, background: '#555555' },
        })
          .composite([{ input: label(`#${item.id} unreadable`, tile), gravity: 'northwest' }])
          .jpeg()
          .toBuffer();
        return { image, readable: false };
      }
    }),
  );

  const image = await sharp({
    create: {
      width: columns * tile + (columns + 1) * SHEET_GAP,
      height: rows * tile + (rows + 1) * SHEET_GAP,
      channels: 3,
      background: SHEET_BACKGROUND,
    },
  })
    .composite(
      tiles.map((rendered, index) => ({
        input: rendered.image,
        left: SHEET_GAP + (index % columns) * (tile + SHEET_GAP),
        top: SHEET_GAP + Math.floor(index / columns) * (tile + SHEET_GAP),
      })),
    )
    .jpeg({ quality: 80, mozjpeg: true })
    .toBuffer();

  return {
    image,
    cells: items.map((item, index) => ({ position: index + 1, id: item.id, readable: tiles[index]!.readable })),
  };
}

/**
 * Draws a label band for the top left corner of a tile.
 *
 * @param text Text of the label.
 * @param tile Size of the tile, to scale the text.
 * @returns An SVG image.
 */
function label(text: string, tile: number): Buffer {
  const fontSize = Math.max(12, Math.round(tile / 12));
  const height = Math.round(fontSize * 1.5);
  const width = Math.min(tile, Math.round(fontSize * 0.62 * text.length + fontSize));
  const escaped = text.replace(/[<>&"]/g, (character) => `&#${character.charCodeAt(0)};`);
  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">` +
      `<rect width="100%" height="100%" fill="#000" fill-opacity="0.7"/>` +
      `<text x="${Math.round(fontSize / 2)}" y="${Math.round(fontSize * 1.1)}" font-family="Arial, Helvetica, sans-serif" ` +
      `font-size="${fontSize}" font-weight="bold" fill="#fff">${escaped}</text></svg>`,
  );
}
