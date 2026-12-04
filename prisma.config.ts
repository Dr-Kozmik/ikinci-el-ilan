import 'dotenv/config';
import { defineConfig } from 'prisma/config';
export default defineConfig({schema:'prisma/schema.prisma',migrations:{path:'prisma/migrations',seed:'tsx --conditions=react-server prisma/seed.ts'},datasource:{url:process.env.DATABASE_URL ?? 'postgresql://kampus:local-kampus-only@127.0.0.1:55432/kampus'}});
