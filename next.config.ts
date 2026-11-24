import type { NextConfig } from "next";
const config: NextConfig = { outputFileTracingRoot: process.cwd(), serverExternalPackages: ["node:sqlite"] };
export default config;
