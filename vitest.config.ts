import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';
import 'dotenv/config';
export default defineConfig({resolve:{alias:{'@':fileURLToPath(new URL('./src',import.meta.url)),'server-only':fileURLToPath(new URL('./tests/server-only.ts',import.meta.url))}},test:{projects:[{extends:true,test:{name:'unit',include:['tests/unit/**/*.test.ts']}},{extends:true,test:{name:'integration',include:['tests/integration/**/*.test.ts'],fileParallelism:false,testTimeout:30000,hookTimeout:30000}}]}});
