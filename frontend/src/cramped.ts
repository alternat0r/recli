// When a terminal leaves little room to type. No DOM code, so it can be tested
// alone.

// A prompt with a folder in it takes some twenty columns, and a command needs a
// few lines for what it answers.
const COLS = 40;
const ROWS = 6;

export const cramped = (cols: number, rows: number) => cols < COLS || rows < ROWS;

// room gives the columns and rows a terminal would have in this many pixels, of
// which beside go to what is around the text.
export function room(pixels: {width: number; height: number}, beside: {width: number; height: number},
    cell: {width: number; height: number}) {
    const fits = (size: number, taken: number, each: number) => Math.max(0, Math.floor((size - taken) / each));
    return {cols: fits(pixels.width, beside.width, cell.width), rows: fits(pixels.height, beside.height, cell.height)};
}
