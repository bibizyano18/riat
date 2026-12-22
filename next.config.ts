import type { NextConfig } from "next";
const config: NextConfig = {
  outputFileTracingRoot: process.cwd(),
  serverExternalPackages: ["pg", "pdfkit"],
  outputFileTracingIncludes: {
    "/api/\\[\\.\\.\\.path\\]": ["./node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf"],
  },
};
export default config;
