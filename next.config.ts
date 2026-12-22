import type { NextConfig } from "next";
const config: NextConfig = {
  outputFileTracingRoot: process.cwd(),
  serverExternalPackages: ["node:sqlite", "pdfkit"],
  outputFileTracingIncludes: {
    "/api/\\[\\.\\.\\.path\\]": ["./sql/schema.sql", "./node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf"],
  },
};
export default config;
