export const createImage = (url: string): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const image = new Image()
    
    // MÁGICA: Só aplica o CORS se a imagem for da internet
    const isExternal = url.startsWith('http');
    if (isExternal) {
      image.crossOrigin = "anonymous";
      image.setAttribute('crossOrigin', 'anonymous');
    }
    
    image.addEventListener('load', () => resolve(image))
    image.addEventListener('error', (error) => reject(error))
    
    // Injeta o Cache Buster na URL final para driblar o cache quebrado do navegador
    image.src = isExternal ? `${url}?cb=${Date.now()}` : url;
  })

export function getRadianAngle(degreeValue: number) {
  return (degreeValue * Math.PI) / 180
}

export default async function getCroppedImg(
  imageSrc: string,
  pixelCrop: { width: number; height: number; x: number; y: number },
  rotation = 0
): Promise<string> {
  const image = await createImage(imageSrc)
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')

  if (!ctx) {
    throw new Error('Não foi possível criar o contexto 2D')
  }

  // Calcula o tamanho da "caixa" segura para a imagem girar sem cortar as pontas
  const safeArea = Math.max(image.width, image.height) * 2
  canvas.width = safeArea
  canvas.height = safeArea

  ctx.translate(safeArea / 2, safeArea / 2)
  ctx.rotate(getRadianAngle(rotation))
  ctx.translate(-safeArea / 2, -safeArea / 2)

  // Desenha a imagem girada no centro do canvas
  ctx.drawImage(
    image,
    safeArea / 2 - image.width / 2,
    safeArea / 2 - image.height / 2
  )

  // Arredondamento seguro para evitar casas decimais no Canvas
  const cropX = Math.round(safeArea / 2 - image.width / 2 + pixelCrop.x);
  const cropY = Math.round(safeArea / 2 - image.height / 2 + pixelCrop.y);
  const cropWidth = Math.max(1, Math.round(pixelCrop.width));
  const cropHeight = Math.max(1, Math.round(pixelCrop.height));

  // Agora extrai APENAS a área que o usuário selecionou com coordenadas inteiras
  const data = ctx.getImageData(
    cropX,
    cropY,
    cropWidth,
    cropHeight
  );

  // Redimensiona o canvas para o tamanho final do corte
  canvas.width = cropWidth;
  canvas.height = cropHeight;

  // Cola a imagem final cortada
  ctx.putImageData(data, 0, 0);

  // Retorna a imagem em Base64 no formato WebP (Mais leve e otimizado!)
  return canvas.toDataURL('image/webp', 0.8);
}