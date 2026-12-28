/** Lists show pictures of 44 px on screens of up to three times as many. */
const SMALL = 132;

/** The picture, and a small square of its middle for lists. */
export async function withSmallOne(photo: Blob): Promise<Blob[]> {
  const image = await createImageBitmap(photo);
  const side = Math.min(image.width, image.height);
  if (side <= SMALL) return [photo];
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = SMALL;
  canvas.getContext('2d')!.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, SMALL, SMALL);
  image.close();
  const small = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85));
  return small ? [photo, small] : [photo];
}
