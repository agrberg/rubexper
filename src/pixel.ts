export function pixelPath(bitmap: readonly string[], x = 0, y = 0): string {
  let path = '';
  bitmap.forEach((row, rowIndex) => {
    [...row].forEach((cell, columnIndex) => {
      if (cell === '#') path += `M${x + columnIndex} ${y + rowIndex}h1v1h-1z`;
    });
  });
  return path;
}
