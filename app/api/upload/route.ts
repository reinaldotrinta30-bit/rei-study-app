import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

// 1. Inicializa o motor de comunicação com as suas chaves secretas do .env
const s3Client = new S3Client({
  region: "auto",
  endpoint: process.env.R2_ENDPOINT!,
  credentials: {
    accessKeyId: process.env.R2_ACCESS_KEY_ID!,
    secretAccessKey: process.env.R2_SECRET_ACCESS_KEY!,
  },
});

export async function POST(request: Request) {
  try {
    const { imageBase64 } = await request.json();

    if (!imageBase64) {
      return NextResponse.json({ error: "Nenhuma imagem foi enviada." }, { status: 400, headers: corsHeaders });
    }

    // 2. Limpa o prefixo do base64 (data:image/webp;base64,...) e converte para arquivo físico (Buffer)
    const base64Data = imageBase64.replace(/^data:image\/\w+;base64,/, "");
    const buffer = Buffer.from(base64Data, 'base64');

    // 3. Gera um nome único e à prova de colisão para a imagem
    const filename = `reino-img-${Date.now()}-${Math.random().toString(36).substring(2, 9)}.webp`;

    // 4. Prepara o pacote para arremessar para a Cloudflare
    const command = new PutObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME!,
      Key: filename,
      Body: buffer,
      ContentType: "image/webp",
      CacheControl: "public, max-age=31536000, immutable", // MÁGICA: Diz para o navegador do aluno guardar a imagem na memória por 1 ano!
    });

    // 5. Dispara para a nuvem
    await s3Client.send(command);

    // 6. Monta a URL pública final que será salva no banco de dados do app
    const imageUrl = `${process.env.NEXT_PUBLIC_R2_PUBLIC_URL}/${filename}`;

    return NextResponse.json({ success: true, url: imageUrl }, { headers: corsHeaders });

  } catch (error) {
    console.error("Erro no motor de Upload para o R2:", error);
    return NextResponse.json({ error: "Falha ao enviar a imagem para as nuvens." }, { status: 500, headers: corsHeaders });
  }
}

export async function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: corsHeaders,
  });
}